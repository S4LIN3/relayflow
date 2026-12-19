from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import require_workspace_role
from app.core.rbac import WorkspaceRole
from app.db.session import get_db
from app.engine.executor import execute_workflow
from app.models.credential import WorkspaceVariable
from app.models.execution import Execution
from app.models.workflow import Workflow
from app.models.workspace import WorkspaceMember
from app.schemas.execution import (
    ExecuteWorkflowRequest,
    ExecutionDetailResponse,
    ExecutionSummaryResponse,
)

router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["executions"])


@router.post(
    "/workflows/{workflow_id}/execute",
    response_model=ExecutionDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
async def execute_workflow_manual(
    workspace_id: str,
    workflow_id: str,
    payload: ExecuteWorkflowRequest | None = None,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> ExecutionDetailResponse:
    res = await db.execute(
        select(Workflow).where(Workflow.id == workflow_id, Workflow.workspace_id == workspace_id)
    )
    wf = res.scalar_one_or_none()
    if wf is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow not found")

    req = payload or ExecuteWorkflowRequest()
    definition = req.definition_override if req.definition_override is not None else wf.draft_definition

    vars_res = await db.execute(
        select(WorkspaceVariable).where(WorkspaceVariable.workspace_id == workspace_id)
    )
    variables = {v.key: v.value for v in vars_res.scalars().all()}

    execution = await execute_workflow(
        db,
        workspace_id=workspace_id,
        workflow_id=wf.id,
        workflow_version=wf.current_version,
        definition=definition,
        trigger_type="manual",
        trigger_payload=req.trigger_payload,
        variables=variables,
    )

    loaded = await db.execute(
        select(Execution)
        .options(selectinload(Execution.node_results))
        .where(Execution.id == execution.id)
    )
    return ExecutionDetailResponse.model_validate(loaded.scalar_one())


@router.get("/executions", response_model=list[ExecutionSummaryResponse])
async def list_executions(
    workspace_id: str,
    workflow_id: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[ExecutionSummaryResponse]:
    stmt = select(Execution).where(Execution.workspace_id == workspace_id)
    if workflow_id:
        stmt = stmt.where(Execution.workflow_id == workflow_id)
    if status_filter:
        stmt = stmt.where(Execution.status == status_filter)
    stmt = stmt.order_by(Execution.started_at.desc()).limit(limit)

    res = await db.execute(stmt)
    return [ExecutionSummaryResponse.model_validate(e) for e in res.scalars().all()]


@router.get("/executions/{execution_id}", response_model=ExecutionDetailResponse)
async def get_execution(
    workspace_id: str,
    execution_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> ExecutionDetailResponse:
    res = await db.execute(
        select(Execution)
        .options(selectinload(Execution.node_results))
        .where(Execution.id == execution_id, Execution.workspace_id == workspace_id)
    )
    execution = res.scalar_one_or_none()
    if execution is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Execution not found")
    return ExecutionDetailResponse.model_validate(execution)


@router.post("/executions/{execution_id}/cancel", response_model=ExecutionDetailResponse)
async def cancel_execution(
    workspace_id: str,
    execution_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> ExecutionDetailResponse:
    res = await db.execute(
        select(Execution)
        .options(selectinload(Execution.node_results))
        .where(Execution.id == execution_id, Execution.workspace_id == workspace_id)
    )
    execution = res.scalar_one_or_none()
    if execution is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Execution not found")
    if execution.status in ("queued", "running", "waiting"):
        execution.status = "cancelled"
        execution.error_message = "Cancelled by user"
        await db.commit()
        await db.refresh(execution)
    return ExecutionDetailResponse.model_validate(execution)


@router.post(
    "/executions/{execution_id}/retry",
    response_model=ExecutionDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
async def retry_execution(
    workspace_id: str,
    execution_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> ExecutionDetailResponse:
    res = await db.execute(
        select(Execution).where(
            Execution.id == execution_id, Execution.workspace_id == workspace_id
        )
    )
    original = res.scalar_one_or_none()
    if original is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Execution not found")

    wf_res = await db.execute(
        select(Workflow).where(Workflow.id == original.workflow_id)
    )
    wf = wf_res.scalar_one_or_none()
    if wf is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow not found")

    retried = await execute_workflow(
        db,
        workspace_id=workspace_id,
        workflow_id=wf.id,
        workflow_version=wf.current_version,
        definition=wf.draft_definition,
        trigger_type="retry",
        trigger_payload=original.trigger_payload or {},
    )
    retried.parent_execution_id = original.id
    await db.commit()

    loaded = await db.execute(
        select(Execution)
        .options(selectinload(Execution.node_results))
        .where(Execution.id == retried.id)
    )
    return ExecutionDetailResponse.model_validate(loaded.scalar_one())
