import asyncio
import time
from collections import defaultdict
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.encryption import decrypt_payload, mask_secrets
from app.engine.context import ExecutionContext
from app.engine.errors import EngineError, GraphValidationError, NodeExecutionError
from app.engine.events import event_bus
from app.engine.graph import ExecutionGraph
from app.models.credential import Credential
from app.models.execution import Execution, ExecutionNodeResult
from app.nodes.registry import node_registry


async def execute_workflow(
    db: AsyncSession,
    *,
    workspace_id: str,
    workflow_id: str,
    workflow_version: int,
    definition: dict[str, Any],
    trigger_type: str = "manual",
    trigger_payload: dict[str, Any] | None = None,
    variables: dict[str, Any] | None = None,
    allow_private_urls: bool = False,
) -> Execution:
    """Execute a workflow definition in dependency order and persist full run traces."""
    started_wall = datetime.now(UTC)
    started_perf = time.perf_counter()

    execution = Execution(
        workspace_id=workspace_id,
        workflow_id=workflow_id,
        workflow_version=workflow_version,
        trigger_type=trigger_type,
        status="running",
        trigger_payload=mask_secrets(trigger_payload or {}),
        started_at=started_wall,
    )
    db.add(execution)
    await db.flush()

    ctx = ExecutionContext(
        execution_id=execution.id,
        workspace_id=workspace_id,
        workflow_id=workflow_id,
        trigger_type=trigger_type,
        variables=variables or {},
        db=db,
        allow_private_urls=allow_private_urls,
    )

    try:
        graph = ExecutionGraph(definition)
        if not graph.nodes:
            execution.status = "succeeded"
            execution.finished_at = datetime.now(UTC)
            execution.duration_ms = int((time.perf_counter() - started_perf) * 1000)
            await db.commit()
            await db.refresh(execution)
            return execution

        order = graph.topological_order()
        triggers = set(graph.find_triggers())
        pending_inputs: dict[str, list[dict[str, Any]]] = defaultdict(list)
        activated: set[str] = set(triggers)

        seed = [trigger_payload] if trigger_payload else []
        for tid in triggers:
            if seed:
                pending_inputs[tid].extend(seed)

        for node_id in order:
            if node_id not in activated:
                continue

            node_def = graph.nodes[node_id]
            node_type = str(node_def.get("type", ""))
            node_name = str(node_def.get("name", node_id))
            node_config = node_def.get("config") or {}
            on_error = str(node_def.get("onError", "stop"))
            retry_cfg = node_def.get("retry") or {}
            max_attempts = max(1, min(int(retry_cfg.get("maxAttempts", 1)), 10))
            backoff_ms = max(0, min(int(retry_cfg.get("backoffMs", 0)), 10_000))
            strategy = str(retry_cfg.get("strategy", "fixed"))

            incoming_items = pending_inputs.get(node_id, [])
            node_impl = node_registry.get(node_type)

            # Resolve workspace-scoped encrypted credential in-memory only (never persisted)
            cred_ref = node_def.get("credentialRef")
            ctx.credential = None
            if cred_ref:
                cred_res = await db.execute(
                    select(Credential).where(
                        Credential.id == str(cred_ref),
                        Credential.workspace_id == workspace_id,
                    )
                )
                cred_row = cred_res.scalar_one_or_none()
                if cred_row is not None:
                    ctx.credential = decrypt_payload(cred_row.encrypted_payload)

            node_start_wall = datetime.now(UTC)
            node_start_perf = time.perf_counter()

            if node_impl is None:
                err_msg = f"Unknown node type '{node_type}'."
                db.add(
                    ExecutionNodeResult(
                        execution_id=execution.id,
                        node_id=node_id,
                        node_name=node_name,
                        node_type=node_type,
                        status="failed",
                        attempt=1,
                        input_data=mask_secrets(incoming_items),
                        output_data={},
                        error_detail={"message": err_msg},
                        started_at=node_start_wall,
                        finished_at=datetime.now(UTC),
                        duration_ms=int((time.perf_counter() - node_start_perf) * 1000),
                    )
                )
                execution.status = "failed"
                execution.failed_node_id = node_id
                execution.error_message = err_msg
                break

            last_error: Exception | None = None
            result = None
            attempt_used = 1

            for attempt in range(1, max_attempts + 1):
                attempt_used = attempt
                try:
                    result = await node_impl.execute(ctx, node_config, incoming_items)
                    last_error = None
                    break
                except Exception as exc:  # noqa: BLE001
                    last_error = exc
                    if attempt < max_attempts and backoff_ms > 0:
                        wait_s = (
                            (backoff_ms * (2 ** (attempt - 1))) / 1000.0
                            if strategy == "exponential"
                            else backoff_ms / 1000.0
                        )
                        await asyncio.sleep(min(wait_s, 5.0))

            duration_ms = int((time.perf_counter() - node_start_perf) * 1000)

            if last_error is not None:
                err_msg = str(last_error)
                db.add(
                    ExecutionNodeResult(
                        execution_id=execution.id,
                        node_id=node_id,
                        node_name=node_name,
                        node_type=node_type,
                        status="failed",
                        attempt=attempt_used,
                        input_data=mask_secrets(incoming_items),
                        output_data={},
                        error_detail={"type": type(last_error).__name__, "message": err_msg},
                        started_at=node_start_wall,
                        finished_at=datetime.now(UTC),
                        duration_ms=duration_ms,
                    )
                )
                if on_error == "continue":
                    for edge in graph.outgoing[node_id]:
                        pending_inputs[edge["target"]].extend(incoming_items)
                        activated.add(edge["target"])
                    continue
                if on_error == "branch":
                    error_item = {"error": err_msg, "node_id": node_id}
                    for edge in graph.outgoing[node_id]:
                        if (edge.get("sourceHandle") or "out") == "error":
                            pending_inputs[edge["target"]].append(error_item)
                            activated.add(edge["target"])
                    continue

                execution.status = "failed"
                execution.failed_node_id = node_id
                execution.error_message = err_msg
                break

            assert result is not None
            outputs = result.items_by_output
            flat_items = [item for bucket in outputs.values() for item in bucket]
            ctx.node_outputs[node_name] = flat_items
            ctx.node_outputs[node_id] = flat_items

            db.add(
                ExecutionNodeResult(
                    execution_id=execution.id,
                    node_id=node_id,
                    node_name=node_name,
                    node_type=node_type,
                    status="succeeded",
                    attempt=attempt_used,
                    input_data=mask_secrets(incoming_items),
                    output_data=mask_secrets(outputs),
                    error_detail=None,
                    started_at=node_start_wall,
                    finished_at=datetime.now(UTC),
                    duration_ms=duration_ms,
                )
            )

            # Propagate items along active outgoing edges
            for edge in graph.outgoing[node_id]:
                handle = edge.get("sourceHandle") or "out"
                branch_items = outputs.get(handle)
                if branch_items:
                    pending_inputs[edge["target"]].extend(branch_items)
                    activated.add(edge["target"])

        if execution.status == "running":
            execution.status = "succeeded"

    except (GraphValidationError, NodeExecutionError, EngineError) as exc:
        execution.status = "failed"
        execution.error_message = str(exc)

    execution.finished_at = datetime.now(UTC)
    execution.duration_ms = int((time.perf_counter() - started_perf) * 1000)
    await db.commit()
    await db.refresh(execution)
    await event_bus.publish(
        workspace_id,
        {
            "type": "execution.finished",
            "execution_id": execution.id,
            "workflow_id": workflow_id,
            "status": execution.status,
            "duration_ms": execution.duration_ms,
        },
    )
    return execution
