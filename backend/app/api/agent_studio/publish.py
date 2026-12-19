import hashlib
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_workspace_role
from app.core.rbac import WorkspaceRole
from app.db.session import get_db
from app.models.agent_studio import Agent, PublishedDeployment
from app.models.workspace import WorkspaceMember
from app.services.agent_studio.orchestration_engine import process_message

router = APIRouter(tags=["agent-publish"])
public_publish_router = APIRouter(tags=["agent-publish-public"])


class DeploymentCreateRequest(BaseModel):
    label: str = Field(default="Production", min_length=1, max_length=120)
    allowed_origins: list[str] = Field(default_factory=lambda: ["*"])


class PublicChatRequest(BaseModel):
    message: str = Field(min_length=1)
    conversation_id: str | None = None


def _hash_key(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


@router.get("/workspaces/{workspace_id}/agents/{agent_id}/deployments")
async def list_deployments(
    workspace_id: str,
    agent_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    res = await db.execute(
        select(PublishedDeployment)
        .where(
            PublishedDeployment.workspace_id == workspace_id,
            PublishedDeployment.agent_id == agent_id,
        )
        .order_by(PublishedDeployment.created_at.desc())
    )
    return [
        {
            "id": d.id,
            "agent_id": d.agent_id,
            "version_number": d.version_number,
            "label": d.label,
            "api_key_prefix": d.api_key_prefix,
            "is_active": d.is_active,
            "allowed_origins": d.allowed_origins,
            "created_at": d.created_at,
        }
        for d in res.scalars().all()
    ]


@router.post(
    "/workspaces/{workspace_id}/agents/{agent_id}/deployments",
    status_code=status.HTTP_201_CREATED,
)
async def create_deployment(
    workspace_id: str,
    agent_id: str,
    payload: DeploymentCreateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    res = await db.execute(
        select(Agent).where(Agent.id == agent_id, Agent.workspace_id == workspace_id)
    )
    agent = res.scalar_one_or_none()
    if agent is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found")

    raw_key = f"rf_ag_{secrets.token_urlsafe(24)}"
    dep = PublishedDeployment(
        workspace_id=workspace_id,
        agent_id=agent_id,
        version_number=agent.current_version,
        label=payload.label.strip(),
        api_key_hash=_hash_key(raw_key),
        api_key_prefix=raw_key[:14] + "••••",
        allowed_origins=payload.allowed_origins,
    )
    db.add(dep)
    await db.commit()
    await db.refresh(dep)
    return {
        "id": dep.id,
        "agent_id": dep.agent_id,
        "version_number": dep.version_number,
        "label": dep.label,
        "api_key": raw_key,  # Shown once on creation only
        "api_key_prefix": dep.api_key_prefix,
        "is_active": dep.is_active,
        "allowed_origins": dep.allowed_origins,
        "created_at": dep.created_at,
    }


@router.delete(
    "/workspaces/{workspace_id}/deployments/{deployment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_deployment(
    workspace_id: str,
    deployment_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(
        select(PublishedDeployment).where(
            PublishedDeployment.id == deployment_id,
            PublishedDeployment.workspace_id == workspace_id,
        )
    )
    dep = res.scalar_one_or_none()
    if dep:
        await db.delete(dep)
        await db.commit()


@router.post("/publish/chat/{agent_id}")
async def public_agent_chat(
    agent_id: str,
    payload: PublicChatRequest,
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer API key",
        )
    raw_key = authorization.split(" ", 1)[1].strip()
    key_hash = _hash_key(raw_key)

    dep_res = await db.execute(
        select(PublishedDeployment).where(
            PublishedDeployment.agent_id == agent_id,
            PublishedDeployment.api_key_hash == key_hash,
            PublishedDeployment.is_active.is_(True),
        )
    )
    dep = dep_res.scalar_one_or_none()
    if dep is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or revoked API key")

    ag_res = await db.execute(select(Agent).where(Agent.id == agent_id))
    agent = ag_res.scalar_one_or_none()
    if agent is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found")

    return await process_message(
        db,
        agent=agent,
        message=payload.message,
        conversation_id=payload.conversation_id,
        channel="api",
    )


@public_publish_router.get("/widget.js")
async def serve_widget_js() -> Response:
    js = """(function(){
  var s=document.currentScript;
  var agentId=s&&s.getAttribute('data-agent-id')||'';
  var apiKey=s&&s.getAttribute('data-api-key')||'';
  var base=(s&&s.getAttribute('data-endpoint'))||(window.location.origin+'/api/v1/publish/chat/'+agentId);
  var btn=document.createElement('button');
  btn.textContent='Chat';
  btn.style.cssText='position:fixed;right:20px;bottom:20px;z-index:9999;background:#005235;color:#fff;border:none;border-radius:999px;padding:12px 18px;font:500 14px system-ui;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.18)';
  var box=document.createElement('div');
  box.style.cssText='display:none;position:fixed;right:20px;bottom:76px;z-index:9999;width:320px;height:420px;background:#fff;border:1px solid #bfc9c0;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.18);flex-direction:column;overflow:hidden;font:13px system-ui';
  box.innerHTML='<div style="background:#005235;color:#fff;padding:12px 14px;font-weight:600">RelayFlow Assistant</div><div id="rf-msgs" style="flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px"></div><form id="rf-f" style="display:flex;border-top:1px solid #eceef0;padding:8px;gap:6px"><input id="rf-i" placeholder="Ask anything..." style="flex:1;padding:6px 8px;border:1px solid #bfc9c0;border-radius:6px"><button type="submit" style="background:#005235;color:#fff;border:none;border-radius:6px;padding:6px 12px;cursor:pointer">Send</button></form>';
  document.body.appendChild(btn);document.body.appendChild(box);
  var convId=null;
  btn.onclick=function(){box.style.display=box.style.display==='flex'?'none':'flex';};
  box.querySelector('#rf-f').onsubmit=function(e){
    e.preventDefault();
    var inp=box.querySelector('#rf-i'),m=inp.value.trim();if(!m)return;inp.value='';
    var msgs=box.querySelector('#rf-msgs');
    var u=document.createElement('div');u.textContent=m;u.style.cssText='align-self:flex-end;background:#dbe5dc;padding:6px 10px;border-radius:8px;max-width:85%';msgs.appendChild(u);
    fetch(base,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+apiKey},body:JSON.stringify({message:m,conversation_id:convId})})
      .then(function(r){return r.json();}).then(function(d){convId=d.conversation_id;var a=document.createElement('div');a.textContent=d.reply||d.detail||'Error';a.style.cssText='align-self:flex-start;background:#f2f4f6;padding:6px 10px;border-radius:8px;max-width:85%';msgs.appendChild(a);msgs.scrollTop=msgs.scrollHeight;});
  };
})();"""
    return Response(content=js, media_type="application/javascript")
