"""Dramatiq worker actors for distributed workflow execution.

Run in production / Docker Compose via:
    dramatiq app.worker.tasks
"""
import asyncio
import logging
from typing import Any

import dramatiq
from dramatiq.brokers.redis import RedisBroker
from sqlalchemy import select

from app.config import get_settings
from app.db.session import get_session_factory
from app.engine.executor import execute_workflow
from app.models.workflow import Workflow

logger = logging.getLogger(__name__)
settings = get_settings()

redis_broker = RedisBroker(url=settings.redis_url)
dramatiq.set_broker(redis_broker)


async def _run_workflow_job(
    workspace_id: str,
    workflow_id: str,
    trigger_type: str,
    trigger_payload: dict[str, Any],
) -> None:
    session_factory = get_session_factory()
    async with session_factory() as db:
        res = await db.execute(
            select(Workflow).where(Workflow.id == workflow_id, Workflow.workspace_id == workspace_id)
        )
        wf = res.scalar_one_or_none()
        if wf is None:
            logger.warning("Skipping job: workflow %s not found", workflow_id)
            return
        await execute_workflow(
            db,
            workspace_id=workspace_id,
            workflow_id=wf.id,
            workflow_version=wf.current_version,
            definition=wf.draft_definition,
            trigger_type=trigger_type,
            trigger_payload=trigger_payload,
        )


@dramatiq.actor(max_retries=3, min_backoff=1000, max_backoff=30_000, queue_name="workflows")
def execute_workflow_task(
    workspace_id: str,
    workflow_id: str,
    trigger_type: str = "webhook",
    trigger_payload: dict[str, Any] | None = None,
) -> None:
    asyncio.run(
        _run_workflow_job(workspace_id, workflow_id, trigger_type, trigger_payload or {})
    )
