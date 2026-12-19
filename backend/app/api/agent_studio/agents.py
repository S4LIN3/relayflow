from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_workspace_role
from app.core.rbac import WorkspaceRole
from app.db.session import get_db
from app.models.agent_studio import (
    Agent,
    AgentTool,
    AgentTopic,
    AgentVersion,
    InstructionHistory,
)
from app.models.user import User
from app.models.workspace import WorkspaceMember

router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["agent-studio"])


class AgentCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = ""
    orchestration_mode: str = Field(default="generative", pattern=r"^(classic|generative)$")
    model_provider: str = Field(default="demo", pattern=r"^(demo|openai|gemini|claude|ollama)$")
    model_name: str = "relayflow-demo-v1"
    temperature: float = Field(default=0.3, ge=0.0, le=2.0)
    system_instructions: str = "You are a helpful AI assistant."
    credential_id: str | None = None
    max_steps: int = Field(default=6, ge=1, le=20)
    require_human_approval: bool = False


class AgentUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = None
    status: str | None = Field(default=None, pattern=r"^(draft|active|disabled)$")
    orchestration_mode: str | None = Field(default=None, pattern=r"^(classic|generative)$")
    model_provider: str | None = Field(default=None, pattern=r"^(demo|openai|gemini|claude|ollama)$")
    model_name: str | None = None
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    system_instructions: str | None = None
    credential_id: str | None = None
    max_steps: int | None = Field(default=None, ge=1, le=20)
    require_human_approval: bool | None = None
    linked_knowledge_ids: list[str] | None = None
    linked_tool_ids: list[str] | None = None
    specialist_agent_ids: list[str] | None = None
    variables_schema: list[dict[str, Any]] | None = None
    publish_version: bool = False
    version_note: str = ""


class AgentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    name: str
    description: str
    status: str
    orchestration_mode: str
    model_provider: str
    model_name: str
    temperature: float
    system_instructions: str
    credential_id: str | None
    max_steps: int
    require_human_approval: bool
    linked_knowledge_ids: list[str]
    linked_tool_ids: list[str]
    specialist_agent_ids: list[str]
    variables_schema: list[dict[str, Any]]
    current_version: int
    created_at: datetime
    updated_at: datetime


class TopicCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = ""
    trigger_phrases: list[str] = Field(default_factory=list)
    workflow_definition: dict[str, Any] = Field(default_factory=dict)


class ToolCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = ""
    tool_type: str = Field(default="rest_api", pattern=r"^(math|datetime|rest_api|custom)$")
    config: dict[str, Any] = Field(default_factory=dict)
    parameters_schema: dict[str, Any] = Field(default_factory=dict)


def _agent_snapshot(agent: Agent) -> dict[str, Any]:
    return {
        "name": agent.name,
        "description": agent.description,
        "orchestration_mode": agent.orchestration_mode,
        "model_provider": agent.model_provider,
        "model_name": agent.model_name,
        "temperature": agent.temperature,
        "system_instructions": agent.system_instructions,
        "linked_knowledge_ids": agent.linked_knowledge_ids,
        "linked_tool_ids": agent.linked_tool_ids,
    }


async def _get_agent_or_404(db: AsyncSession, workspace_id: str, agent_id: str) -> Agent:
    res = await db.execute(
        select(Agent).where(Agent.id == agent_id, Agent.workspace_id == workspace_id)
    )
    agent = res.scalar_one_or_none()
    if agent is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found")
    return agent


@router.get("/agents", response_model=list[AgentResponse])
async def list_agents(
    workspace_id: str,
    q: str | None = Query(default=None, max_length=120),
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[AgentResponse]:
    stmt = select(Agent).where(Agent.workspace_id == workspace_id)
    if q:
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(Agent.name.ilike(pattern) | Agent.description.ilike(pattern))
    stmt = stmt.order_by(Agent.updated_at.desc())
    res = await db.execute(stmt)
    return [AgentResponse.model_validate(a) for a in res.scalars().all()]


@router.post("/agents", response_model=AgentResponse, status_code=status.HTTP_201_CREATED)
async def create_agent(
    workspace_id: str,
    payload: AgentCreateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AgentResponse:
    agent = Agent(
        workspace_id=workspace_id,
        created_by=actor.id,
        **payload.model_dump(),
    )
    db.add(agent)
    await db.flush()
    db.add(
        AgentVersion(
            agent_id=agent.id,
            version_number=1,
            snapshot=_agent_snapshot(agent),
            note="Initial version",
            created_by=actor.id,
        )
    )
    db.add(
        InstructionHistory(
            agent_id=agent.id,
            instructions=agent.system_instructions,
            temperature=agent.temperature,
            created_by=actor.id,
        )
    )
    await db.commit()
    await db.refresh(agent)
    return AgentResponse.model_validate(agent)


@router.get("/agents/{agent_id}", response_model=AgentResponse)
async def get_agent(
    workspace_id: str,
    agent_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> AgentResponse:
    return AgentResponse.model_validate(await _get_agent_or_404(db, workspace_id, agent_id))


@router.patch("/agents/{agent_id}", response_model=AgentResponse)
async def update_agent(
    workspace_id: str,
    agent_id: str,
    payload: AgentUpdateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AgentResponse:
    agent = await _get_agent_or_404(db, workspace_id, agent_id)
    prev_instructions = agent.system_instructions
    data = payload.model_dump(exclude_unset=True, exclude={"publish_version", "version_note"})
    for key, val in data.items():
        setattr(agent, key, val)

    if "system_instructions" in data and data["system_instructions"] != prev_instructions:
        db.add(
            InstructionHistory(
                agent_id=agent.id,
                instructions=agent.system_instructions,
                temperature=agent.temperature,
                created_by=actor.id,
            )
        )
    if payload.publish_version:
        agent.current_version += 1
        db.add(
            AgentVersion(
                agent_id=agent.id,
                version_number=agent.current_version,
                snapshot=_agent_snapshot(agent),
                note=payload.version_note or f"Published v{agent.current_version}",
                created_by=actor.id,
            )
        )
    await db.commit()
    await db.refresh(agent)
    return AgentResponse.model_validate(agent)


@router.delete("/agents/{agent_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_agent(
    workspace_id: str,
    agent_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> None:
    agent = await _get_agent_or_404(db, workspace_id, agent_id)
    await db.delete(agent)
    await db.commit()


@router.post("/agents/{agent_id}/duplicate", response_model=AgentResponse, status_code=status.HTTP_201_CREATED)
async def duplicate_agent(
    workspace_id: str,
    agent_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AgentResponse:
    orig = await _get_agent_or_404(db, workspace_id, agent_id)
    copy_agent = Agent(
        workspace_id=workspace_id,
        created_by=actor.id,
        name=f"{orig.name} (Copy)",
        description=orig.description,
        status="draft",
        orchestration_mode=orig.orchestration_mode,
        model_provider=orig.model_provider,
        model_name=orig.model_name,
        temperature=orig.temperature,
        system_instructions=orig.system_instructions,
        credential_id=orig.credential_id,
        max_steps=orig.max_steps,
        require_human_approval=orig.require_human_approval,
        linked_knowledge_ids=list(orig.linked_knowledge_ids or []),
        linked_tool_ids=list(orig.linked_tool_ids or []),
        specialist_agent_ids=list(orig.specialist_agent_ids or []),
        variables_schema=list(orig.variables_schema or []),
    )
    db.add(copy_agent)
    await db.commit()
    await db.refresh(copy_agent)
    return AgentResponse.model_validate(copy_agent)


@router.get("/agents/{agent_id}/versions")
async def list_agent_versions(
    workspace_id: str,
    agent_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    await _get_agent_or_404(db, workspace_id, agent_id)
    res = await db.execute(
        select(AgentVersion)
        .where(AgentVersion.agent_id == agent_id)
        .order_by(AgentVersion.version_number.desc())
    )
    return [
        {
            "id": v.id,
            "version_number": v.version_number,
            "note": v.note,
            "snapshot": v.snapshot,
            "created_at": v.created_at,
        }
        for v in res.scalars().all()
    ]


@router.get("/agents/{agent_id}/instructions/history")
async def list_instruction_history(
    workspace_id: str,
    agent_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    await _get_agent_or_404(db, workspace_id, agent_id)
    res = await db.execute(
        select(InstructionHistory)
        .where(InstructionHistory.agent_id == agent_id)
        .order_by(InstructionHistory.created_at.desc())
        .limit(30)
    )
    return [
        {
            "id": h.id,
            "instructions": h.instructions,
            "temperature": h.temperature,
            "created_at": h.created_at,
        }
        for h in res.scalars().all()
    ]


# ---------- Topics (Classic mode) ----------

@router.get("/agents/{agent_id}/topics")
async def list_topics(
    workspace_id: str,
    agent_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    await _get_agent_or_404(db, workspace_id, agent_id)
    res = await db.execute(select(AgentTopic).where(AgentTopic.agent_id == agent_id))
    return [
        {
            "id": t.id,
            "agent_id": t.agent_id,
            "name": t.name,
            "description": t.description,
            "trigger_phrases": t.trigger_phrases,
            "workflow_definition": t.workflow_definition,
            "is_active": t.is_active,
        }
        for t in res.scalars().all()
    ]


@router.post("/agents/{agent_id}/topics", status_code=status.HTTP_201_CREATED)
async def create_topic(
    workspace_id: str,
    agent_id: str,
    payload: TopicCreateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await _get_agent_or_404(db, workspace_id, agent_id)
    topic = AgentTopic(agent_id=agent_id, **payload.model_dump())
    db.add(topic)
    await db.commit()
    await db.refresh(topic)
    return {
        "id": topic.id,
        "agent_id": topic.agent_id,
        "name": topic.name,
        "description": topic.description,
        "trigger_phrases": topic.trigger_phrases,
        "workflow_definition": topic.workflow_definition,
        "is_active": topic.is_active,
    }


@router.delete("/agents/{agent_id}/topics/{topic_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_topic(
    workspace_id: str,
    agent_id: str,
    topic_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> None:
    await _get_agent_or_404(db, workspace_id, agent_id)
    res = await db.execute(
        select(AgentTopic).where(AgentTopic.id == topic_id, AgentTopic.agent_id == agent_id)
    )
    topic = res.scalar_one_or_none()
    if topic:
        await db.delete(topic)
        await db.commit()


# ---------- Tools ----------

@router.get("/tools")
async def list_tools(
    workspace_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    res = await db.execute(
        select(AgentTool).where(AgentTool.workspace_id == workspace_id).order_by(AgentTool.created_at.desc())
    )
    return [
        {
            "id": t.id,
            "workspace_id": t.workspace_id,
            "name": t.name,
            "description": t.description,
            "tool_type": t.tool_type,
            "config": t.config,
            "parameters_schema": t.parameters_schema,
        }
        for t in res.scalars().all()
    ]


@router.post("/tools", status_code=status.HTTP_201_CREATED)
async def create_tool(
    workspace_id: str,
    payload: ToolCreateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    tool = AgentTool(workspace_id=workspace_id, **payload.model_dump())
    db.add(tool)
    await db.commit()
    await db.refresh(tool)
    return {
        "id": tool.id,
        "workspace_id": tool.workspace_id,
        "name": tool.name,
        "description": tool.description,
        "tool_type": tool.tool_type,
        "config": tool.config,
        "parameters_schema": tool.parameters_schema,
    }


@router.delete("/tools/{tool_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_tool(
    workspace_id: str,
    tool_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(
        select(AgentTool).where(AgentTool.id == tool_id, AgentTool.workspace_id == workspace_id)
    )
    tool = res.scalar_one_or_none()
    if tool:
        await db.delete(tool)
        await db.commit()
