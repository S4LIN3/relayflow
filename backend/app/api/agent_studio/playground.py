from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_workspace_role
from app.core.rbac import WorkspaceRole
from app.db.session import get_db
from app.models.agent_studio import Agent, ChatMessage, Conversation, ExecutionTrace
from app.models.workspace import WorkspaceMember
from app.services.agent_studio.orchestration_engine import process_message

router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["agent-playground"])


class PlaygroundChatRequest(BaseModel):
    agent_id: str
    message: str = Field(default="")
    conversation_id: str | None = None
    approval_granted: bool | None = None
    session_variables: dict[str, Any] | None = None


@router.get("/agents/{agent_id}/conversations")
async def list_conversations(
    workspace_id: str,
    agent_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    res = await db.execute(
        select(Conversation)
        .where(Conversation.workspace_id == workspace_id, Conversation.agent_id == agent_id)
        .order_by(Conversation.updated_at.desc())
        .limit(30)
    )
    return [
        {
            "id": c.id,
            "agent_id": c.agent_id,
            "channel": c.channel,
            "pending_approval": c.pending_approval,
            "created_at": c.created_at,
            "updated_at": c.updated_at,
        }
        for c in res.scalars().all()
    ]


@router.post("/playground/chat")
async def playground_chat(
    workspace_id: str,
    payload: PlaygroundChatRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    res = await db.execute(
        select(Agent).where(Agent.id == payload.agent_id, Agent.workspace_id == workspace_id)
    )
    agent = res.scalar_one_or_none()
    if agent is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found")

    return await process_message(
        db,
        agent=agent,
        message=payload.message,
        conversation_id=payload.conversation_id,
        channel="playground",
        approval_granted=payload.approval_granted,
        session_variables=payload.session_variables,
    )


@router.get("/playground/conversations/{conversation_id}")
async def get_conversation(
    workspace_id: str,
    conversation_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    res = await db.execute(
        select(Conversation).where(
            Conversation.id == conversation_id, Conversation.workspace_id == workspace_id
        )
    )
    conv = res.scalar_one_or_none()
    if conv is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")

    msgs = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.conversation_id == conv.id)
        .order_by(ChatMessage.created_at.asc())
    )
    traces = await db.execute(
        select(ExecutionTrace)
        .where(ExecutionTrace.conversation_id == conv.id)
        .order_by(ExecutionTrace.created_at.asc())
    )
    return {
        "id": conv.id,
        "agent_id": conv.agent_id,
        "channel": conv.channel,
        "pending_approval": conv.pending_approval,
        "session_variables": conv.session_variables,
        "messages": [
            {"id": m.id, "role": m.role, "content": m.content, "created_at": m.created_at}
            for m in msgs.scalars().all()
        ],
        "traces": [
            {
                "id": t.id,
                "status": t.status,
                "steps": t.steps,
                "duration_ms": t.duration_ms,
                "created_at": t.created_at,
            }
            for t in traces.scalars().all()
        ],
    }


@router.delete("/playground/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(
    workspace_id: str,
    conversation_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(
        select(Conversation).where(
            Conversation.id == conversation_id, Conversation.workspace_id == workspace_id
        )
    )
    conv = res.scalar_one_or_none()
    if conv:
        await db.delete(conv)
        await db.commit()
