from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_workspace_role
from app.core.encryption import encrypt_payload, mask_secrets
from app.core.rbac import WorkspaceRole
from app.db.session import get_db
from app.models.credential import Credential, WorkspaceVariable
from app.models.user import User
from app.models.workspace import WorkspaceMember
from app.services.audit import record_audit

router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["credentials-and-variables"])


class CredentialCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    type: str = Field(
        default="api_key",
        pattern=r"^(api_key|bearer|basic|oauth2|database|custom)$",
    )
    payload: dict[str, Any] = Field(min_length=1)


class CredentialRotateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    payload: dict[str, Any] | None = None


class CredentialResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    name: str
    type: str
    key_version: str
    metadata_preview: dict[str, Any]
    rotated_at: datetime | None
    created_at: datetime


class VariableUpsertRequest(BaseModel):
    key: str = Field(min_length=1, max_length=120, pattern=r"^[A-Za-z_][A-Za-z0-9_]*$")
    value: str
    description: str = Field(default="", max_length=240)


class VariableResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    key: str
    value: str
    description: str
    created_at: datetime


# ---------- Credentials (never expose decrypted payload) ----------

@router.get("/credentials", response_model=list[CredentialResponse])
async def list_credentials(
    workspace_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[CredentialResponse]:
    res = await db.execute(
        select(Credential)
        .where(Credential.workspace_id == workspace_id)
        .order_by(Credential.created_at.desc())
    )
    return [CredentialResponse.model_validate(c) for c in res.scalars().all()]


@router.post(
    "/credentials",
    response_model=CredentialResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_credential(
    workspace_id: str,
    payload: CredentialCreateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CredentialResponse:
    cred = Credential(
        workspace_id=workspace_id,
        name=payload.name.strip(),
        type=payload.type,
        encrypted_payload=encrypt_payload(payload.payload),
        metadata_preview=mask_secrets(payload.payload),
        created_by=actor.id,
    )
    db.add(cred)
    await db.flush()
    await record_audit(
        db,
        action="credential.create",
        resource_type="credential",
        workspace_id=workspace_id,
        actor_id=actor.id,
        resource_id=cred.id,
        details={"name": cred.name, "type": cred.type},
    )
    await db.commit()
    await db.refresh(cred)
    return CredentialResponse.model_validate(cred)


@router.patch("/credentials/{credential_id}", response_model=CredentialResponse)
async def rotate_credential(
    workspace_id: str,
    credential_id: str,
    payload: CredentialRotateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.ADMIN)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CredentialResponse:
    res = await db.execute(
        select(Credential).where(
            Credential.id == credential_id, Credential.workspace_id == workspace_id
        )
    )
    cred = res.scalar_one_or_none()
    if cred is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Credential not found")

    if payload.name is not None:
        cred.name = payload.name.strip()
    if payload.payload is not None:
        cred.encrypted_payload = encrypt_payload(payload.payload)
        cred.metadata_preview = mask_secrets(payload.payload)
        cred.rotated_at = datetime.now(UTC)

    await record_audit(
        db,
        action="credential.rotate",
        resource_type="credential",
        workspace_id=workspace_id,
        actor_id=actor.id,
        resource_id=cred.id,
        details={"name": cred.name, "rotated": payload.payload is not None},
    )
    await db.commit()
    await db.refresh(cred)
    return CredentialResponse.model_validate(cred)


@router.delete("/credentials/{credential_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_credential(
    workspace_id: str,
    credential_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.ADMIN)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(
        select(Credential).where(
            Credential.id == credential_id, Credential.workspace_id == workspace_id
        )
    )
    cred = res.scalar_one_or_none()
    if cred is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Credential not found")
    await record_audit(
        db,
        action="credential.delete",
        resource_type="credential",
        workspace_id=workspace_id,
        actor_id=actor.id,
        resource_id=cred.id,
        details={"name": cred.name},
    )
    await db.delete(cred)
    await db.commit()


# ---------- Workspace Variables ----------

@router.get("/variables", response_model=list[VariableResponse])
async def list_variables(
    workspace_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[VariableResponse]:
    res = await db.execute(
        select(WorkspaceVariable)
        .where(WorkspaceVariable.workspace_id == workspace_id)
        .order_by(WorkspaceVariable.key.asc())
    )
    return [VariableResponse.model_validate(v) for v in res.scalars().all()]


@router.post("/variables", response_model=VariableResponse, status_code=status.HTTP_201_CREATED)
async def create_variable(
    workspace_id: str,
    payload: VariableUpsertRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> VariableResponse:
    existing = await db.execute(
        select(WorkspaceVariable).where(
            WorkspaceVariable.workspace_id == workspace_id,
            WorkspaceVariable.key == payload.key,
        )
    )
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Variable key already exists"
        )
    var = WorkspaceVariable(
        workspace_id=workspace_id,
        key=payload.key,
        value=payload.value,
        description=payload.description.strip(),
    )
    db.add(var)
    await db.commit()
    await db.refresh(var)
    return VariableResponse.model_validate(var)


@router.delete("/variables/{variable_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_variable(
    workspace_id: str,
    variable_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(
        select(WorkspaceVariable).where(
            WorkspaceVariable.id == variable_id, WorkspaceVariable.workspace_id == workspace_id
        )
    )
    var = res.scalar_one_or_none()
    if var is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Variable not found")
    await db.delete(var)
    await db.commit()
