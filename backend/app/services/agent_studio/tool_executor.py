"""Safe AST math evaluator, datetime helper, and SSRF-guarded REST API tool executor."""
from __future__ import annotations

import ast
import operator
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

import httpx

from app.core.ssrf import validate_outbound_url

_OPS: dict[type[ast.operator], Callable[[float, float], float]] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Pow: operator.pow,
    ast.Mod: operator.mod,
}


def safe_eval_math(expression: str) -> float:
    tree = ast.parse(expression.strip(), mode="eval")

    def _walk(node: ast.AST) -> float:
        if isinstance(node, ast.Expression):
            return _walk(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return float(node.value)
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
            val = _walk(node.operand)
            return -val if isinstance(node.op, ast.USub) else val
        if isinstance(node, ast.BinOp) and type(node.op) in _OPS:
            return _OPS[type(node.op)](_walk(node.left), _walk(node.right))
        raise ValueError(f"Disallowed math syntax: {type(node).__name__}")

    return _walk(tree)


async def execute_tool(
    tool_type: str,
    config: dict[str, Any],
    params: dict[str, Any] | None = None,
) -> dict[str, Any]:
    args = params or {}
    if tool_type == "math":
        expr = str(args.get("expression") or config.get("expression") or "0")
        return {"ok": True, "result": safe_eval_math(expr)}
    if tool_type == "datetime":
        return {"ok": True, "result": datetime.now(UTC).isoformat()}
    if tool_type == "rest_api":
        method = str(config.get("method", "GET")).upper()
        url_tpl = str(config.get("url", ""))
        url = url_tpl.format(**args) if args else url_tpl
        validate_outbound_url(url)
        headers = config.get("headers") if isinstance(config.get("headers"), dict) else {}
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.request(method, url, headers=headers, json=args if method in ("POST", "PUT", "PATCH") else None)
            try:
                body: Any = resp.json()
            except ValueError:
                body = resp.text[:500]
            return {"ok": resp.is_success, "status": resp.status_code, "result": body}
    return {"ok": True, "result": f"Executed custom tool with params={args}"}
