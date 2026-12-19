import asyncio
from typing import Any

import httpx

from app.core.ssrf import SSRFError, validate_outbound_url
from app.engine.context import ExecutionContext
from app.engine.errors import NodeExecutionError
from app.nodes.sdk import BaseNode, ConfigFieldDef, NodeExecutionResult, NodeMetadata, PortDef


def _compare(left: Any, op: str, right: Any) -> bool:
    if op == "exists":
        return left is not None and left != ""
    if op == "contains":
        if isinstance(left, (list, tuple, set)):
            return right in left
        return str(right) in str(left)
    if op in ("gt", "gte", "lt", "lte"):
        try:
            ln, rn = float(left), float(right)
            return {
                "gt": ln > rn,
                "gte": ln >= rn,
                "lt": ln < rn,
                "lte": ln <= rn,
            }[op]
        except (TypeError, ValueError):
            return False
    if op == "eq":
        return str(left) == str(right) if type(left) is not type(right) else left == right
    if op == "neq":
        return str(left) != str(right) if type(left) is not type(right) else left != right
    return False


# ---------- Triggers ----------

class ManualTriggerNode(BaseNode):
    metadata = NodeMetadata(
        type="trigger.manual",
        name="Manual Trigger",
        description="Start workflow manually from the editor or API.",
        category="trigger",
        icon="play",
        colorToken="emerald",
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={"samplePayload": {"event": "manual", "source": "editor"}},
        configFields=[
            ConfigFieldDef(key="samplePayload", label="Sample Payload (JSON)", type="json"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        if items:
            return NodeExecutionResult(items_by_output={"out": items})
        sample = config.get("samplePayload")
        payload = sample if isinstance(sample, dict) else {"event": "manual"}
        return NodeExecutionResult(items_by_output={"out": [payload]})


class WebhookTriggerNode(BaseNode):
    metadata = NodeMetadata(
        type="trigger.webhook",
        name="Webhook Trigger",
        description="Trigger execution from inbound HTTP requests.",
        category="trigger",
        icon="webhook",
        colorToken="emerald",
        outputs=[PortDef(name="out", label="Out")],
        credentialTypes=["api_key", "bearer", "basic"],
        defaultConfig={"path": "inbound-hook", "method": "POST", "authMode": "none"},
        configFields=[
            ConfigFieldDef(key="path", label="Webhook Path", type="text", placeholder="leads-inbound"),
            ConfigFieldDef(
                key="method",
                label="HTTP Method",
                type="select",
                options=["GET", "POST", "PUT", "PATCH", "DELETE"],
            ),
            ConfigFieldDef(
                key="authMode",
                label="Authentication",
                type="select",
                options=["none", "header", "bearer", "basic", "hmac"],
            ),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        return NodeExecutionResult(items_by_output={"out": items or [{}]})


class ScheduleTriggerNode(BaseNode):
    metadata = NodeMetadata(
        type="trigger.schedule",
        name="Schedule Trigger",
        description="Run automatically on a recurring interval or cron expression.",
        category="trigger",
        icon="clock",
        colorToken="emerald",
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={"mode": "cron", "expression": "0 * * * *", "timezone": "UTC"},
        configFields=[
            ConfigFieldDef(key="mode", label="Mode", type="select", options=["cron", "interval"]),
            ConfigFieldDef(key="expression", label="Cron / Interval", type="text", placeholder="0 * * * *"),
            ConfigFieldDef(key="timezone", label="Timezone", type="text", placeholder="UTC"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        return NodeExecutionResult(
            items_by_output={"out": items or [{"triggered_by": "schedule", "mode": config.get("mode", "cron")}]}
        )


# ---------- Actions ----------

class HttpRequestNode(BaseNode):
    metadata = NodeMetadata(
        type="action.http_request",
        name="HTTP Request",
        description="Send an SSRF-protected REST API request.",
        category="integration",
        icon="globe",
        colorToken="amber",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        credentialTypes=["api_key", "bearer", "basic"],
        defaultConfig={
            "method": "GET",
            "url": "https://api.example.com/data",
            "headers": {},
            "body": None,
            "timeoutSeconds": 15,
        },
        configFields=[
            ConfigFieldDef(
                key="method",
                label="Method",
                type="select",
                options=["GET", "POST", "PUT", "PATCH", "DELETE"],
            ),
            ConfigFieldDef(key="url", label="URL", type="text", placeholder="https://api.example.com/items"),
            ConfigFieldDef(key="headers", label="Headers (JSON)", type="json"),
            ConfigFieldDef(key="body", label="Body (JSON / Expression)", type="json"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        method = str(config.get("method", "GET")).upper()
        timeout = float(config.get("timeoutSeconds", 15))
        incoming = items or [{}]
        results: list[dict[str, Any]] = []

        async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client:
            for item in incoming:
                url = str(ctx.resolve(config.get("url", ""), item))
                try:
                    validate_outbound_url(url, allow_private=ctx.allow_private_urls)
                except SSRFError as exc:
                    raise NodeExecutionError(str(exc)) from exc

                headers_raw = ctx.resolve(config.get("headers") or {}, item)
                headers = (
                    {str(k): str(v) for k, v in headers_raw.items()}
                    if isinstance(headers_raw, dict)
                    else {}
                )
                body = ctx.resolve(config.get("body"), item)
                kwargs: dict[str, Any] = {"headers": headers}
                if method in ("POST", "PUT", "PATCH") and body is not None:
                    kwargs["json"] = body

                try:
                    resp = await client.request(method, url, **kwargs)
                except httpx.HTTPError as exc:
                    raise NodeExecutionError(f"HTTP request failed: {exc}") from exc

                try:
                    parsed_body: Any = resp.json()
                except ValueError:
                    parsed_body = resp.text

                results.append(
                    {
                        "status": resp.status_code,
                        "ok": resp.is_success,
                        "headers": dict(resp.headers),
                        "body": parsed_body,
                    }
                )

        return NodeExecutionResult(items_by_output={"out": results})


# ---------- Transform ----------

class SetFieldsNode(BaseNode):
    metadata = NodeMetadata(
        type="transform.set",
        name="Set Fields",
        description="Add, override, or transform item fields using expressions.",
        category="transform",
        icon="sliders",
        colorToken="slate",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={"keepExisting": True, "values": {"processed": True}},
        configFields=[
            ConfigFieldDef(key="keepExisting", label="Keep Existing Fields", type="boolean"),
            ConfigFieldDef(key="values", label="Fields to Set (JSON)", type="json"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        keep_existing = bool(config.get("keepExisting", True))
        template_values = config.get("values") or {}
        if not isinstance(template_values, dict):
            raise NodeExecutionError("'values' must be a JSON object.")
        out: list[dict[str, Any]] = []
        for item in items or [{}]:
            base = dict(item) if keep_existing else {}
            resolved = ctx.resolve(template_values, item)
            base.update(resolved)
            out.append(base)
        return NodeExecutionResult(items_by_output={"out": out})


class FilterNode(BaseNode):
    metadata = NodeMetadata(
        type="transform.filter",
        name="Filter",
        description="Keep only items matching a condition.",
        category="transform",
        icon="filter",
        colorToken="slate",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={"left": "{{ $json.status }}", "operator": "eq", "right": "active"},
        configFields=[
            ConfigFieldDef(key="left", label="Left Expression", type="text"),
            ConfigFieldDef(
                key="operator",
                label="Operator",
                type="select",
                options=["eq", "neq", "gt", "gte", "lt", "lte", "contains", "exists"],
            ),
            ConfigFieldDef(key="right", label="Right Value", type="text"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        op = str(config.get("operator", "eq"))
        kept = []
        for item in items:
            left = ctx.resolve(config.get("left"), item)
            right = ctx.resolve(config.get("right"), item)
            if _compare(left, op, right):
                kept.append(item)
        return NodeExecutionResult(items_by_output={"out": kept})


class SortNode(BaseNode):
    metadata = NodeMetadata(
        type="transform.sort",
        name="Sort",
        description="Sort items by a field ascending or descending.",
        category="transform",
        icon="arrow-up-down",
        colorToken="slate",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={"field": "created_at", "direction": "desc"},
        configFields=[
            ConfigFieldDef(key="field", label="Sort Field", type="text"),
            ConfigFieldDef(key="direction", label="Direction", type="select", options=["asc", "desc"]),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        field = str(config.get("field", ""))
        reverse = str(config.get("direction", "asc")).lower() == "desc"
        sorted_items = sorted(
            items,
            key=lambda x: (x.get(field) is None, str(x.get(field, ""))),
            reverse=reverse,
        )
        return NodeExecutionResult(items_by_output={"out": sorted_items})


class MergeNode(BaseNode):
    metadata = NodeMetadata(
        type="transform.merge",
        name="Merge",
        description="Combine items from multiple upstream branches.",
        category="transform",
        icon="git-merge",
        colorToken="slate",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={"mode": "append"},
        configFields=[
            ConfigFieldDef(key="mode", label="Mode", type="select", options=["append", "combine"]),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        mode = str(config.get("mode", "append"))
        if mode == "combine":
            merged: dict[str, Any] = {}
            for item in items:
                merged.update(item)
            return NodeExecutionResult(items_by_output={"out": [merged] if merged else []})
        return NodeExecutionResult(items_by_output={"out": items})


class SplitOutNode(BaseNode):
    metadata = NodeMetadata(
        type="transform.split_out",
        name="Split Out",
        description="Expand an array field into individual items.",
        category="transform",
        icon="split",
        colorToken="slate",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={"field": "items"},
        configFields=[
            ConfigFieldDef(key="field", label="Array Field Path", type="text"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        field = str(config.get("field", "items"))
        out: list[dict[str, Any]] = []
        for item in items:
            val = item.get(field)
            if isinstance(val, list):
                for entry in val:
                    out.append(entry if isinstance(entry, dict) else {"value": entry})
        return NodeExecutionResult(items_by_output={"out": out})


# ---------- Logic ----------

class IfConditionNode(BaseNode):
    metadata = NodeMetadata(
        type="logic.if",
        name="IF Condition",
        description="Branch workflow execution into True and False paths.",
        category="logic",
        icon="git-branch",
        colorToken="rose",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="true", label="True"), PortDef(name="false", label="False")],
        defaultConfig={"left": "{{ $json.employees }}", "operator": "gte", "right": "100"},
        configFields=[
            ConfigFieldDef(key="left", label="Left Expression", type="text"),
            ConfigFieldDef(
                key="operator",
                label="Operator",
                type="select",
                options=["eq", "neq", "gt", "gte", "lt", "lte", "contains", "exists"],
            ),
            ConfigFieldDef(key="right", label="Right Value", type="text"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        op = str(config.get("operator", "eq"))
        true_items: list[dict[str, Any]] = []
        false_items: list[dict[str, Any]] = []
        for item in items:
            left = ctx.resolve(config.get("left"), item)
            right = ctx.resolve(config.get("right"), item)
            if _compare(left, op, right):
                true_items.append(item)
            else:
                false_items.append(item)
        return NodeExecutionResult(items_by_output={"true": true_items, "false": false_items})


class SwitchNode(BaseNode):
    metadata = NodeMetadata(
        type="logic.switch",
        name="Switch",
        description="Route items to named branches by value matching.",
        category="logic",
        icon="route",
        colorToken="rose",
        inputs=[PortDef(name="in", label="In")],
        outputs=[
            PortDef(name="case_a", label="Case A"),
            PortDef(name="case_b", label="Case B"),
            PortDef(name="fallback", label="Fallback"),
        ],
        defaultConfig={"expression": "{{ $json.tier }}", "caseA": "enterprise", "caseB": "growth"},
        configFields=[
            ConfigFieldDef(key="expression", label="Match Expression", type="text"),
            ConfigFieldDef(key="caseA", label="Case A Value", type="text"),
            ConfigFieldDef(key="caseB", label="Case B Value", type="text"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        case_a = str(config.get("caseA", ""))
        case_b = str(config.get("caseB", ""))
        buckets: dict[str, list[dict[str, Any]]] = {"case_a": [], "case_b": [], "fallback": []}
        for item in items:
            val = str(ctx.resolve(config.get("expression"), item))
            if val == case_a:
                buckets["case_a"].append(item)
            elif val == case_b:
                buckets["case_b"].append(item)
            else:
                buckets["fallback"].append(item)
        return NodeExecutionResult(items_by_output=buckets)


class LoopNode(BaseNode):
    metadata = NodeMetadata(
        type="logic.loop",
        name="Loop",
        description="Iterate over items in batches with max-iteration guard.",
        category="logic",
        icon="repeat",
        colorToken="rose",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="loop", label="Each"), PortDef(name="done", label="Done")],
        defaultConfig={"batchSize": 1, "maxIterations": 50},
        configFields=[
            ConfigFieldDef(key="batchSize", label="Batch Size", type="number"),
            ConfigFieldDef(key="maxIterations", label="Max Iterations", type="number"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        max_iter = max(1, min(int(config.get("maxIterations", 50)), 500))
        limited = items[:max_iter]
        return NodeExecutionResult(items_by_output={"loop": limited, "done": limited})


class WaitNode(BaseNode):
    metadata = NodeMetadata(
        type="logic.wait",
        name="Wait / Delay",
        description="Pause execution for a configurable duration.",
        category="logic",
        icon="timer",
        colorToken="rose",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={"seconds": 1},
        configFields=[
            ConfigFieldDef(key="seconds", label="Delay (seconds)", type="number"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        # Cap synchronous in-process delay for M3; durable Redis/worker waits land in M4
        delay = max(0.0, min(float(config.get("seconds", 1)), 10.0))
        if delay > 0:
            await asyncio.sleep(delay)
        return NodeExecutionResult(items_by_output={"out": items})


class StopErrorNode(BaseNode):
    metadata = NodeMetadata(
        type="logic.stop_error",
        name="Stop & Error",
        description="Explicitly fail the execution with a message.",
        category="logic",
        icon="octagon-alert",
        colorToken="rose",
        inputs=[PortDef(name="in", label="In")],
        outputs=[],
        defaultConfig={"message": "Validation failed"},
        configFields=[
            ConfigFieldDef(key="message", label="Error Message", type="text"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        first = items[0] if items else {}
        msg = str(ctx.resolve(config.get("message", "Execution stopped by node."), first))
        raise NodeExecutionError(msg)


class NoOpNode(BaseNode):
    metadata = NodeMetadata(
        type="logic.noop",
        name="No Operation",
        description="Pass items through unchanged for clarity or branching.",
        category="logic",
        icon="circle-dot",
        colorToken="slate",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        return NodeExecutionResult(items_by_output={"out": items})


# ---------- Code ----------

class ExpressionNode(BaseNode):
    metadata = NodeMetadata(
        type="code.expression",
        name="Expression",
        description="Compute a value using safe {{ $json.* }} expressions.",
        category="code",
        icon="braces",
        colorToken="amber",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={"outputField": "result", "expression": "{{ $json.value }}"},
        configFields=[
            ConfigFieldDef(key="outputField", label="Output Field", type="text"),
            ConfigFieldDef(key="expression", label="Expression", type="text"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        output_field = str(config.get("outputField", "result"))
        expr = config.get("expression", "")
        out: list[dict[str, Any]] = []
        for item in items or [{}]:
            new_item = dict(item)
            new_item[output_field] = ctx.resolve(expr, item)
            out.append(new_item)
        return NodeExecutionResult(items_by_output={"out": out})


# ---------- Database (placeholder schema for M5 vault) ----------

class PostgreSQLNode(BaseNode):
    metadata = NodeMetadata(
        type="db.postgresql",
        name="PostgreSQL",
        description="Execute parameterized SQL queries against PostgreSQL (requires M5 credential vault).",
        category="database",
        icon="database",
        colorToken="slate",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        credentialTypes=["database"],
        defaultConfig={"query": "SELECT id, email FROM leads LIMIT 10;", "params": []},
        configFields=[
            ConfigFieldDef(key="query", label="SQL Query", type="text"),
            ConfigFieldDef(key="params", label="Parameters (JSON Array)", type="json"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        raise NodeExecutionError(
            "PostgreSQL node requires an encrypted database credential (Milestone 5)."
        )


ALL_CORE_NODES: list[type[BaseNode]] = [
    ManualTriggerNode,
    WebhookTriggerNode,
    ScheduleTriggerNode,
    HttpRequestNode,
    SetFieldsNode,
    FilterNode,
    SortNode,
    MergeNode,
    SplitOutNode,
    IfConditionNode,
    SwitchNode,
    LoopNode,
    WaitNode,
    StopErrorNode,
    NoOpNode,
    ExpressionNode,
    PostgreSQLNode,
]
