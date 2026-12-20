import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_workspace_role
from app.core.rbac import WorkspaceRole
from app.db.session import get_db
from app.models.audit import AuditLog
from app.models.user import User
from app.models.workspace import Workspace, WorkspaceMember
from app.schemas.workspace import (
    AuditLogResponse,
    MemberInviteRequest,
    MemberRoleUpdateRequest,
    WorkspaceCreateRequest,
    WorkspaceMemberResponse,
    WorkspaceResponse,
    WorkspaceUpdateRequest,
)
from app.services.audit import record_audit

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug[:120] if slug else "workspace"


@router.get("", response_model=list[WorkspaceResponse])
async def list_workspaces(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[WorkspaceResponse]:
    result = await db.execute(
        select(Workspace, WorkspaceMember.role)
        .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
        .where(WorkspaceMember.user_id == user.id)
        .order_by(Workspace.created_at.asc())
    )
    items: list[WorkspaceResponse] = []
    for ws, role in result.all():
        resp = WorkspaceResponse.model_validate(ws)
        resp.role = role
        items.append(resp)
    return items


@router.post("", response_model=WorkspaceResponse, status_code=status.HTTP_201_CREATED)
async def create_workspace(
    payload: WorkspaceCreateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WorkspaceResponse:
    slug = payload.slug or f"{_slugify(payload.name)}-{uuid.uuid4().hex[:6]}"
    existing = await db.execute(select(Workspace).where(Workspace.slug == slug))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Workspace slug is already taken",
        )

    ws = Workspace(
        name=payload.name.strip(),
        slug=slug,
        owner_id=user.id,
        settings={"defaultTimezone": "UTC", "executionRetentionDays": 30},
    )
    db.add(ws)
    await db.flush()

    db.add(
        WorkspaceMember(
            workspace_id=ws.id,
            user_id=user.id,
            role=WorkspaceRole.OWNER.value,
        )
    )
    await record_audit(
        db,
        action="workspace.create",
        resource_type="workspace",
        workspace_id=ws.id,
        actor_id=user.id,
        resource_id=ws.id,
        details={"name": ws.name, "slug": ws.slug},
    )
    await db.commit()
    await db.refresh(ws)

    resp = WorkspaceResponse.model_validate(ws)
    resp.role = WorkspaceRole.OWNER.value
    return resp


@router.get("/{workspace_id}", response_model=WorkspaceResponse)
async def get_workspace(
    workspace_id: str,
    membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> WorkspaceResponse:
    result = await db.execute(select(Workspace).where(Workspace.id == workspace_id))
    ws = result.scalar_one_or_none()
    if ws is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    resp = WorkspaceResponse.model_validate(ws)
    resp.role = membership.role
    return resp


@router.patch("/{workspace_id}", response_model=WorkspaceResponse)
async def update_workspace(
    workspace_id: str,
    payload: WorkspaceUpdateRequest,
    membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.ADMIN)),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WorkspaceResponse:
    result = await db.execute(select(Workspace).where(Workspace.id == workspace_id))
    ws = result.scalar_one_or_none()
    if ws is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")

    if payload.name is not None:
        ws.name = payload.name.strip()
    if payload.settings is not None:
        merged = dict(ws.settings or {})
        merged.update(payload.settings)
        ws.settings = merged

    await record_audit(
        db,
        action="workspace.update",
        resource_type="workspace",
        workspace_id=ws.id,
        actor_id=user.id,
        resource_id=ws.id,
        details={"name": ws.name},
    )
    await db.commit()
    await db.refresh(ws)

    resp = WorkspaceResponse.model_validate(ws)
    resp.role = membership.role
    return resp


@router.get("/{workspace_id}/members", response_model=list[WorkspaceMemberResponse])
async def list_members(
    workspace_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[WorkspaceMemberResponse]:
    result = await db.execute(
        select(WorkspaceMember, User)
        .join(User, User.id == WorkspaceMember.user_id)
        .where(WorkspaceMember.workspace_id == workspace_id)
        .order_by(WorkspaceMember.joined_at.asc())
    )
    return [
        WorkspaceMemberResponse(
            id=member.id,
            user_id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=member.role,
            joined_at=member.joined_at,
        )
        for member, user in result.all()
    ]


@router.post(
    "/{workspace_id}/members",
    response_model=WorkspaceMemberResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_member(
    workspace_id: str,
    payload: MemberInviteRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.ADMIN)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WorkspaceMemberResponse:
    if payload.role == WorkspaceRole.OWNER:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot directly assign owner role",
        )
    email = payload.email.lower().strip()
    user_res = await db.execute(select(User).where(User.email == email))
    target_user = user_res.scalar_one_or_none()
    if target_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No registered user found with that email",
        )

    existing_res = await db.execute(
        select(WorkspaceMember).where(
            WorkspaceMember.workspace_id == workspace_id,
            WorkspaceMember.user_id == target_user.id,
        )
    )
    if existing_res.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User is already a member of this workspace",
        )

    member = WorkspaceMember(
        workspace_id=workspace_id,
        user_id=target_user.id,
        role=payload.role.value,
    )
    db.add(member)
    await record_audit(
        db,
        action="workspace.member_add",
        resource_type="workspace_member",
        workspace_id=workspace_id,
        actor_id=actor.id,
        resource_id=target_user.id,
        details={"email": email, "role": payload.role.value},
    )
    await db.commit()
    await db.refresh(member)

    return WorkspaceMemberResponse(
        id=member.id,
        user_id=target_user.id,
        email=target_user.email,
        full_name=target_user.full_name,
        role=member.role,
        joined_at=member.joined_at,
    )


@router.patch("/{workspace_id}/members/{member_id}", response_model=WorkspaceMemberResponse)
async def update_member_role(
    workspace_id: str,
    member_id: str,
    payload: MemberRoleUpdateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.ADMIN)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WorkspaceMemberResponse:
    if payload.role == WorkspaceRole.OWNER:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot promote member directly to owner",
        )
    result = await db.execute(
        select(WorkspaceMember, User)
        .join(User, User.id == WorkspaceMember.user_id)
        .where(
            WorkspaceMember.id == member_id,
            WorkspaceMember.workspace_id == workspace_id,
        )
    )
    row = result.first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")
    member, target_user = row
    if member.role == WorkspaceRole.OWNER.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot modify the workspace owner's role",
        )

    member.role = payload.role.value
    await record_audit(
        db,
        action="workspace.member_role_update",
        resource_type="workspace_member",
        workspace_id=workspace_id,
        actor_id=actor.id,
        resource_id=target_user.id,
        details={"role": payload.role.value},
    )
    await db.commit()
    await db.refresh(member)

    return WorkspaceMemberResponse(
        id=member.id,
        user_id=target_user.id,
        email=target_user.email,
        full_name=target_user.full_name,
        role=member.role,
        joined_at=member.joined_at,
    )


@router.delete("/{workspace_id}/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(
    workspace_id: str,
    member_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.ADMIN)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    result = await db.execute(
        select(WorkspaceMember).where(
            WorkspaceMember.id == member_id,
            WorkspaceMember.workspace_id == workspace_id,
        )
    )
    member = result.scalar_one_or_none()
    if member is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")
    if member.role == WorkspaceRole.OWNER.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot remove the workspace owner",
        )

    await db.delete(member)
    await record_audit(
        db,
        action="workspace.member_remove",
        resource_type="workspace_member",
        workspace_id=workspace_id,
        actor_id=actor.id,
        resource_id=member.user_id,
    )
    await db.commit()


@router.get("/{workspace_id}/audit-logs", response_model=list[AuditLogResponse])
async def list_audit_logs(
    workspace_id: str,
    limit: int = Query(default=50, ge=1, le=200),
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[AuditLogResponse]:
    result = await db.execute(
        select(AuditLog)
        .where(AuditLog.workspace_id == workspace_id)
        .order_by(AuditLog.created_at.desc())
        .limit(limit)
    )
    return [AuditLogResponse.model_validate(log) for log in result.scalars().all()]
