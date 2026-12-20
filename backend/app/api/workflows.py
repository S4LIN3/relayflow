from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_workspace_role
from app.core.rbac import WorkspaceRole
from app.db.session import get_db
from app.models.user import User
from app.models.workflow import Folder, Workflow, WorkflowVersion, default_workflow_definition
from app.models.workspace import WorkspaceMember
from app.schemas.workflow import (
    FolderCreateRequest,
    FolderResponse,
    WorkflowCreateRequest,
    WorkflowDetailResponse,
    WorkflowExportResponse,
    WorkflowImportRequest,
    WorkflowSummaryResponse,
    WorkflowUpdateRequest,
    WorkflowVersionResponse,
)
from app.services.audit import record_audit

router = APIRouter(prefix="/workspaces/{workspace_id}", tags=["workflows"])


def _to_summary(wf: Workflow) -> WorkflowSummaryResponse:
    nodes = (wf.draft_definition or {}).get("nodes") or []
    return WorkflowSummaryResponse(
        id=wf.id,
        workspace_id=wf.workspace_id,
        folder_id=wf.folder_id,
        name=wf.name,
        description=wf.description,
        is_active=wf.is_active,
        current_version=wf.current_version,
        node_count=len(nodes) if isinstance(nodes, list) else 0,
        created_at=wf.created_at,
        updated_at=wf.updated_at,
    )


def _to_detail(wf: Workflow) -> WorkflowDetailResponse:
    summary = _to_summary(wf)
    return WorkflowDetailResponse(**summary.model_dump(), draft_definition=wf.draft_definition or {})


async def _get_workflow_or_404(db: AsyncSession, workspace_id: str, workflow_id: str) -> Workflow:
    result = await db.execute(
        select(Workflow).where(Workflow.id == workflow_id, Workflow.workspace_id == workspace_id)
    )
    wf = result.scalar_one_or_none()
    if wf is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow not found")
    return wf


# ---------- Folders ----------

@router.get("/folders", response_model=list[FolderResponse])
async def list_folders(
    workspace_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[FolderResponse]:
    result = await db.execute(
        select(Folder).where(Folder.workspace_id == workspace_id).order_by(Folder.name.asc())
    )
    return [FolderResponse.model_validate(f) for f in result.scalars().all()]


@router.post("/folders", response_model=FolderResponse, status_code=status.HTTP_201_CREATED)
async def create_folder(
    workspace_id: str,
    payload: FolderCreateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> FolderResponse:
    name = payload.name.strip()
    existing = await db.execute(
        select(Folder).where(Folder.workspace_id == workspace_id, Folder.name == name)
    )
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A folder with this name already exists",
        )
    folder = Folder(workspace_id=workspace_id, name=name)
    db.add(folder)
    await db.commit()
    await db.refresh(folder)
    return FolderResponse.model_validate(folder)


@router.delete("/folders/{folder_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_folder(
    workspace_id: str,
    folder_id: str,
    delete_workflows: bool = Query(default=False),
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> None:
    result = await db.execute(
        select(Folder).where(Folder.id == folder_id, Folder.workspace_id == workspace_id)
    )
    folder = result.scalar_one_or_none()
    if folder is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Folder not found")
    wf_result = await db.execute(
        select(Workflow).where(
            Workflow.workspace_id == workspace_id,
            Workflow.folder_id == folder_id,
        )
    )
    workflows_in_folder = list(wf_result.scalars().all())
    if delete_workflows:
        for wf in workflows_in_folder:
            await db.delete(wf)
    else:
        for wf in workflows_in_folder:
            wf.folder_id = None
    await db.delete(folder)
    await db.commit()


# ---------- Workflows CRUD ----------

@router.get("/workflows", response_model=list[WorkflowSummaryResponse])
async def list_workflows(
    workspace_id: str,
    q: str | None = Query(default=None, max_length=120),
    folder_id: str | None = Query(default=None),
    active: bool | None = Query(default=None),
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[WorkflowSummaryResponse]:
    stmt = select(Workflow).where(Workflow.workspace_id == workspace_id)
    if folder_id:
        stmt = stmt.where(Workflow.folder_id == folder_id)
    if active is not None:
        stmt = stmt.where(Workflow.is_active.is_(active))
    if q:
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(Workflow.name.ilike(pattern) | Workflow.description.ilike(pattern))
    stmt = stmt.order_by(Workflow.updated_at.desc())

    result = await db.execute(stmt)
    return [_to_summary(wf) for wf in result.scalars().all()]


@router.post(
    "/workflows",
    response_model=WorkflowDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_workflow(
    workspace_id: str,
    payload: WorkflowCreateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WorkflowDetailResponse:
    definition = (
        payload.definition.model_dump()
        if payload.definition is not None
        else default_workflow_definition()
    )
    wf = Workflow(
        workspace_id=workspace_id,
        folder_id=payload.folder_id,
        created_by=actor.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        draft_definition=definition,
        current_version=1,
    )
    db.add(wf)
    await db.flush()

    db.add(
        WorkflowVersion(
            workflow_id=wf.id,
            version_number=1,
            definition=definition,
            commit_note="Initial version",
            created_by=actor.id,
        )
    )
    await record_audit(
        db,
        action="workflow.create",
        resource_type="workflow",
        workspace_id=workspace_id,
        actor_id=actor.id,
        resource_id=wf.id,
        details={"name": wf.name},
    )
    await db.commit()
    await db.refresh(wf)
    return _to_detail(wf)


@router.get("/workflows/{workflow_id}", response_model=WorkflowDetailResponse)
async def get_workflow(
    workspace_id: str,
    workflow_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> WorkflowDetailResponse:
    wf = await _get_workflow_or_404(db, workspace_id, workflow_id)
    return _to_detail(wf)


@router.patch("/workflows/{workflow_id}", response_model=WorkflowDetailResponse)
async def update_workflow(
    workspace_id: str,
    workflow_id: str,
    payload: WorkflowUpdateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WorkflowDetailResponse:
    wf = await _get_workflow_or_404(db, workspace_id, workflow_id)

    if payload.name is not None:
        wf.name = payload.name.strip()
    if payload.description is not None:
        wf.description = payload.description.strip()
    if "folder_id" in payload.model_fields_set:
        wf.folder_id = payload.folder_id
    if payload.is_active is not None:
        wf.is_active = payload.is_active
    if payload.definition is not None:
        wf.draft_definition = payload.definition.model_dump()

    if payload.save_version:
        wf.current_version += 1
        db.add(
            WorkflowVersion(
                workflow_id=wf.id,
                version_number=wf.current_version,
                definition=wf.draft_definition,
                commit_note=payload.commit_note.strip() or f"Version {wf.current_version}",
                created_by=actor.id,
            )
        )
        await record_audit(
            db,
            action="workflow.version_publish",
            resource_type="workflow",
            workspace_id=workspace_id,
            actor_id=actor.id,
            resource_id=wf.id,
            details={"version": wf.current_version, "note": payload.commit_note.strip()},
        )

    await db.commit()
    await db.refresh(wf)
    return _to_detail(wf)


@router.delete("/workflows/{workflow_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_workflow(
    workspace_id: str,
    workflow_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    wf = await _get_workflow_or_404(db, workspace_id, workflow_id)
    await record_audit(
        db,
        action="workflow.delete",
        resource_type="workflow",
        workspace_id=workspace_id,
        actor_id=actor.id,
        resource_id=wf.id,
        details={"name": wf.name},
    )
    await db.delete(wf)
    await db.commit()


@router.post(
    "/workflows/{workflow_id}/duplicate",
    response_model=WorkflowDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
async def duplicate_workflow(
    workspace_id: str,
    workflow_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WorkflowDetailResponse:
    original = await _get_workflow_or_404(db, workspace_id, workflow_id)
    copy_wf = Workflow(
        workspace_id=workspace_id,
        folder_id=original.folder_id,
        created_by=actor.id,
        name=f"{original.name} (Copy)",
        description=original.description,
        is_active=False,
        current_version=1,
        draft_definition=dict(original.draft_definition or default_workflow_definition()),
    )
    db.add(copy_wf)
    await db.flush()
    db.add(
        WorkflowVersion(
            workflow_id=copy_wf.id,
            version_number=1,
            definition=copy_wf.draft_definition,
            commit_note=f"Duplicated from {original.name}",
            created_by=actor.id,
        )
    )
    await db.commit()
    await db.refresh(copy_wf)
    return _to_detail(copy_wf)


# ---------- Versions ----------

@router.get("/workflows/{workflow_id}/versions", response_model=list[WorkflowVersionResponse])
async def list_workflow_versions(
    workspace_id: str,
    workflow_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[WorkflowVersionResponse]:
    await _get_workflow_or_404(db, workspace_id, workflow_id)
    result = await db.execute(
        select(WorkflowVersion)
        .where(WorkflowVersion.workflow_id == workflow_id)
        .order_by(WorkflowVersion.version_number.desc())
    )
    return [WorkflowVersionResponse.model_validate(v) for v in result.scalars().all()]


@router.post(
    "/workflows/{workflow_id}/versions/{version_number}/restore",
    response_model=WorkflowDetailResponse,
)
async def restore_workflow_version(
    workspace_id: str,
    workflow_id: str,
    version_number: int,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WorkflowDetailResponse:
    wf = await _get_workflow_or_404(db, workspace_id, workflow_id)
    ver_res = await db.execute(
        select(WorkflowVersion).where(
            WorkflowVersion.workflow_id == workflow_id,
            WorkflowVersion.version_number == version_number,
        )
    )
    version = ver_res.scalar_one_or_none()
    if version is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version not found")

    wf.draft_definition = dict(version.definition)
    wf.current_version += 1
    db.add(
        WorkflowVersion(
            workflow_id=wf.id,
            version_number=wf.current_version,
            definition=wf.draft_definition,
            commit_note=f"Restored from v{version_number}",
            created_by=actor.id,
        )
    )
    await record_audit(
        db,
        action="workflow.version_restore",
        resource_type="workflow",
        workspace_id=workspace_id,
        actor_id=actor.id,
        resource_id=wf.id,
        details={"restored_from": version_number, "new_version": wf.current_version},
    )
    await db.commit()
    await db.refresh(wf)
    return _to_detail(wf)


# ---------- Import / Export (RelayFlow + n8n-compatible portable format) ----------

def _to_portable_export(definition: dict) -> tuple[list[dict], dict]:
    """Convert RelayFlow definition into n8n-compatible nodes + connections structure."""
    raw_nodes = definition.get("nodes") or []
    raw_edges = definition.get("edges") or []
    id_to_name = {n["id"]: n.get("name") or n["id"] for n in raw_nodes}

    portable_nodes = [
        {
            "id": n["id"],
            "name": n.get("name") or n["id"],
            "type": n.get("type", "logic.noop"),
            "typeVersion": n.get("typeVersion", 1),
            "position": [
                int((n.get("position") or {}).get("x", 0)),
                int((n.get("position") or {}).get("y", 0)),
            ],
            "parameters": n.get("config") or {},
        }
        for n in raw_nodes
    ]

    connections: dict = {}
    for edge in raw_edges:
        src_name = id_to_name.get(edge.get("source", ""), edge.get("source", ""))
        tgt_name = id_to_name.get(edge.get("target", ""), edge.get("target", ""))
        src_bucket = connections.setdefault(src_name, {"main": [[]]})
        src_bucket["main"][0].append(
            {
                "node": tgt_name,
                "type": edge.get("sourceHandle") or "main",
                "index": 0,
            }
        )
    return portable_nodes, connections


def _from_portable_import(payload: WorkflowImportRequest) -> dict:
    """Accept either native RelayFlow definition or n8n-style nodes/connections JSON."""
    if payload.definition is not None:
        return payload.definition.model_dump()

    raw_nodes = payload.nodes or []
    raw_conns = payload.connections or {}
    nodes = []
    name_to_id: dict[str, str] = {}

    for idx, n in enumerate(raw_nodes):
        nid = str(n.get("id") or f"node_{idx + 1}")
        name = str(n.get("name") or nid)
        name_to_id[name] = nid
        pos = n.get("position") or [idx * 240, 120]
        if isinstance(pos, list) and len(pos) >= 2:
            position = {"x": float(pos[0]), "y": float(pos[1])}
        elif isinstance(pos, dict):
            position = {"x": float(pos.get("x", 0)), "y": float(pos.get("y", 0))}
        else:
            position = {"x": float(idx * 240), "y": 120.0}

        nodes.append(
            {
                "id": nid,
                "type": str(n.get("type", "logic.noop")),
                "typeVersion": int(n.get("typeVersion", 1) or 1),
                "name": name,
                "position": position,
                "config": n.get("parameters") if isinstance(n.get("parameters"), dict) else (n.get("config") or {}),
                "credentialRef": None,
                "onError": "stop",
                "retry": {"maxAttempts": 1, "backoffMs": 0, "strategy": "fixed"},
            }
        )

    edges = []
    edge_idx = 1
    for src_name, conn_obj in raw_conns.items():
        src_id = name_to_id.get(src_name, src_name)
        main_groups = (conn_obj or {}).get("main") or []
        for group in main_groups:
            for link in group or []:
                tgt_name = link.get("node", "")
                tgt_id = name_to_id.get(tgt_name, tgt_name)
                if not tgt_id:
                    continue
                handle = link.get("type") or "out"
                if handle == "main":
                    handle = "out"
                edges.append(
                    {
                        "id": f"edge_{edge_idx}",
                        "source": src_id,
                        "sourceHandle": handle,
                        "target": tgt_id,
                        "targetHandle": "in",
                    }
                )
                edge_idx += 1

    return {
        "schemaVersion": "1.0",
        "settings": {
            "timezone": "UTC",
            "timeoutSeconds": 300,
            "errorWorkflowId": None,
            "saveExecutionMode": "all",
        },
        "nodes": nodes,
        "edges": edges,
        "groups": [],
    }


@router.get("/workflows/{workflow_id}/export", response_model=WorkflowExportResponse)
async def export_workflow(
    workspace_id: str,
    workflow_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> WorkflowExportResponse:
    wf = await _get_workflow_or_404(db, workspace_id, workflow_id)
    definition = wf.draft_definition or default_workflow_definition()
    portable_nodes, connections = _to_portable_export(definition)
    return WorkflowExportResponse(
        schemaVersion="1.0",
        format="relayflow+n8n",
        name=wf.name,
        description=wf.description,
        active=wf.is_active,
        nodes=portable_nodes,
        connections=connections,
        settings=definition.get("settings") or {},
        definition=definition,
        exportedAt=datetime.now(UTC),
    )


@router.post(
    "/workflows/import",
    response_model=WorkflowDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
async def import_workflow(
    workspace_id: str,
    payload: WorkflowImportRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    actor: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WorkflowDetailResponse:
    definition = _from_portable_import(payload)
    wf = Workflow(
        workspace_id=workspace_id,
        folder_id=payload.folder_id,
        created_by=actor.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        draft_definition=definition,
        current_version=1,
    )
    db.add(wf)
    await db.flush()
    db.add(
        WorkflowVersion(
            workflow_id=wf.id,
            version_number=1,
            definition=definition,
            commit_note="Imported from JSON",
            created_by=actor.id,
        )
    )
    await record_audit(
        db,
        action="workflow.import",
        resource_type="workflow",
        workspace_id=workspace_id,
        actor_id=actor.id,
        resource_id=wf.id,
        details={"name": wf.name, "node_count": len(definition.get("nodes", []))},
    )
    await db.commit()
    await db.refresh(wf)
    return _to_detail(wf)
