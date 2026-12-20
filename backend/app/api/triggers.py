from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_workspace_role
from app.core.encryption import mask_secrets
from app.core.rbac import WorkspaceRole
from app.db.session import get_db
from app.engine.executor import execute_workflow
from app.models.trigger import WebhookEndpoint, WorkflowSchedule
from app.models.workflow import Workflow
from app.models.workspace import WorkspaceMember

router = APIRouter(tags=["triggers"])
public_hooks_router = APIRouter(tags=["webhooks"])


class WebhookCreateRequest(BaseModel):
    workflow_id: str
    path: str = Field(min_length=2, max_length=160, pattern=r"^[a-zA-Z0-9_-]+$")
    methods: list[str] = Field(default_factory=lambda: ["GET", "POST", "PUT", "PATCH", "DELETE"])
    auth_mode: str = Field(default="none")
    auth_token: str | None = None
    response_config: dict[str, Any] = Field(
        default_factory=lambda: {"statusCode": 200, "mode": "onReceived"}
    )


class WebhookResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    workflow_id: str
    path: str
    methods: list[str]
    auth_mode: str
    response_config: dict[str, Any]
    is_active: bool
    created_at: datetime


class ScheduleCreateRequest(BaseModel):
    workflow_id: str
    kind: str = Field(default="cron", pattern=r"^(cron|interval)$")
    expression: str = Field(min_length=1, max_length=120)
    timezone: str = Field(default="UTC", max_length=64)
    is_active: bool = True


class ScheduleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    workflow_id: str
    kind: str
    expression: str
    timezone: str
    is_active: bool
    last_run_at: datetime | None
    created_at: datetime


# ---------- Webhook Management ----------

@router.get("/workspaces/{workspace_id}/webhooks", response_model=list[WebhookResponse])
async def list_webhooks(
    workspace_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[WebhookResponse]:
    res = await db.execute(
        select(WebhookEndpoint)
        .where(WebhookEndpoint.workspace_id == workspace_id)
        .order_by(WebhookEndpoint.created_at.desc())
    )
    return [WebhookResponse.model_validate(w) for w in res.scalars().all()]


@router.post(
    "/workspaces/{workspace_id}/webhooks",
    response_model=WebhookResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_webhook(
    workspace_id: str,
    payload: WebhookCreateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> WebhookResponse:
    wf_res = await db.execute(
        select(Workflow).where(
            Workflow.id == payload.workflow_id, Workflow.workspace_id == workspace_id
        )
    )
    if wf_res.scalar_one_or_none() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow not found")

    dup = await db.execute(select(WebhookEndpoint).where(WebhookEndpoint.path == payload.path))
    if dup.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Webhook path already in use")

    hook = WebhookEndpoint(
        workspace_id=workspace_id,
        workflow_id=payload.workflow_id,
        path=payload.path,
        methods=[m.upper() for m in payload.methods],
        auth_mode=payload.auth_mode,
        auth_token_hint=payload.auth_token,
        response_config=payload.response_config,
    )
    db.add(hook)
    await db.commit()
    await db.refresh(hook)
    return WebhookResponse.model_validate(hook)


@router.delete("/workspaces/{workspace_id}/webhooks/{webhook_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_webhook(
    workspace_id: str,
    webhook_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(
        select(WebhookEndpoint).where(
            WebhookEndpoint.id == webhook_id, WebhookEndpoint.workspace_id == workspace_id
        )
    )
    hook = res.scalar_one_or_none()
    if hook is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Webhook not found")
    await db.delete(hook)
    await db.commit()


# ---------- Public Webhook Ingress ----------

@public_hooks_router.api_route(
    "/hooks/{path}",
    methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
)
async def receive_webhook(
    path: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    res = await db.execute(
        select(WebhookEndpoint).where(
            WebhookEndpoint.path == path, WebhookEndpoint.is_active.is_(True)
        )
    )
    hook = res.scalar_one_or_none()
    if hook is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Webhook not found")

    if request.method.upper() not in [m.upper() for m in (hook.methods or [])]:
        raise HTTPException(status_code=status.HTTP_405_METHOD_NOT_ALLOWED, detail="Method not allowed")

    if hook.auth_mode == "bearer" and hook.auth_token_hint:
        auth_header = request.headers.get("authorization", "")
        if auth_header != f"Bearer {hook.auth_token_hint}":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid bearer token")
    elif hook.auth_mode == "header" and hook.auth_token_hint:
        token_header = request.headers.get("x-webhook-token", "")
        if token_header != hook.auth_token_hint:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid webhook token")

    wf_res = await db.execute(select(Workflow).where(Workflow.id == hook.workflow_id))
    wf = wf_res.scalar_one_or_none()
    if wf is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target workflow not found")

    try:
        body_data = await request.json()
    except Exception:  # noqa: BLE001
        raw = await request.body()
        body_data = {"raw": raw.decode("utf-8", errors="replace")} if raw else {}

    trigger_payload: dict[str, Any] = {
        "method": request.method,
        "path": path,
        "query": dict(request.query_params),
        "headers": mask_secrets(dict(request.headers)),
        "body": body_data,
    }
    if isinstance(body_data, dict):
        trigger_payload.update(body_data)

    execution = await execute_workflow(
        db,
        workspace_id=hook.workspace_id,
        workflow_id=wf.id,
        workflow_version=wf.current_version,
        definition=wf.draft_definition,
        trigger_type="webhook",
        trigger_payload=trigger_payload,
    )

    return {
        "received": True,
        "execution_id": execution.id,
        "status": execution.status,
        "workflow_id": wf.id,
    }


# ---------- Schedules ----------

@router.get("/workspaces/{workspace_id}/schedules", response_model=list[ScheduleResponse])
async def list_schedules(
    workspace_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[ScheduleResponse]:
    res = await db.execute(
        select(WorkflowSchedule)
        .where(WorkflowSchedule.workspace_id == workspace_id)
        .order_by(WorkflowSchedule.created_at.desc())
    )
    return [ScheduleResponse.model_validate(s) for s in res.scalars().all()]


@router.post(
    "/workspaces/{workspace_id}/schedules",
    response_model=ScheduleResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_schedule(
    workspace_id: str,
    payload: ScheduleCreateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> ScheduleResponse:
    wf_res = await db.execute(
        select(Workflow).where(
            Workflow.id == payload.workflow_id, Workflow.workspace_id == workspace_id
        )
    )
    if wf_res.scalar_one_or_none() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow not found")

    sched = WorkflowSchedule(
        workspace_id=workspace_id,
        workflow_id=payload.workflow_id,
        kind=payload.kind,
        expression=payload.expression.strip(),
        timezone=payload.timezone.strip() or "UTC",
        is_active=payload.is_active,
    )
    db.add(sched)
    await db.commit()
    await db.refresh(sched)
    return ScheduleResponse.model_validate(sched)


@router.delete("/workspaces/{workspace_id}/schedules/{schedule_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_schedule(
    workspace_id: str,
    schedule_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(
        select(WorkflowSchedule).where(
            WorkflowSchedule.id == schedule_id, WorkflowSchedule.workspace_id == workspace_id
        )
    )
    sched = res.scalar_one_or_none()
    if sched is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Schedule not found")
    await db.delete(sched)
    await db.commit()
