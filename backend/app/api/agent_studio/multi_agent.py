from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_workspace_role
from app.core.rbac import WorkspaceRole
from app.db.session import get_db
from app.models.agent_studio import Agent
from app.models.workspace import WorkspaceMember
from app.services.agent_studio.multi_agent_router import route_multi_agent

router = APIRouter(prefix="/workspaces/{workspace_id}/multi-agent", tags=["multi-agent"])


class MultiAgentRouteRequest(BaseModel):
    supervisor_id: str
    message: str = Field(min_length=1)
    specialist_ids: list[str] | None = None


@router.post("/route")
async def multi_agent_route(
    workspace_id: str,
    payload: MultiAgentRouteRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    res = await db.execute(
        select(Agent).where(Agent.id == payload.supervisor_id, Agent.workspace_id == workspace_id)
    )
    supervisor = res.scalar_one_or_none()
    if supervisor is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Supervisor agent not found")

    return await route_multi_agent(
        db,
        workspace_id=workspace_id,
        supervisor=supervisor,
        message=payload.message,
        specialist_ids=payload.specialist_ids,
    )
