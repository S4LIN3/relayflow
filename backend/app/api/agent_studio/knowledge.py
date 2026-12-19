from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_workspace_role
from app.config import get_settings
from app.core.rbac import WorkspaceRole
from app.db.session import get_db
from app.models.agent_studio import DocumentChunk, KnowledgeDocument, KnowledgeSource
from app.models.workspace import WorkspaceMember
from app.services.agent_studio.embeddings import (
    chunk_text,
    embed_text,
    extract_text,
    search_knowledge_sources,
)

router = APIRouter(prefix="/workspaces/{workspace_id}/knowledge", tags=["knowledge-rag"])


class KnowledgeSourceCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = ""


class KnowledgeSearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=1000)
    top_k: int = Field(default=4, ge=1, le=20)


async def _get_source_or_404(db: AsyncSession, workspace_id: str, source_id: str) -> KnowledgeSource:
    res = await db.execute(
        select(KnowledgeSource).where(
            KnowledgeSource.id == source_id, KnowledgeSource.workspace_id == workspace_id
        )
    )
    src = res.scalar_one_or_none()
    if src is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Knowledge source not found")
    return src


@router.get("")
async def list_sources(
    workspace_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    res = await db.execute(
        select(KnowledgeSource)
        .where(KnowledgeSource.workspace_id == workspace_id)
        .order_by(KnowledgeSource.created_at.desc())
    )
    sources = list(res.scalars().all())
    out = []
    for src in sources:
        docs_res = await db.execute(
            select(KnowledgeDocument).where(KnowledgeDocument.source_id == src.id)
        )
        docs = list(docs_res.scalars().all())
        out.append(
            {
                "id": src.id,
                "workspace_id": src.workspace_id,
                "name": src.name,
                "description": src.description,
                "document_count": len(docs),
                "chunk_count": sum(d.chunk_count for d in docs),
                "documents": [
                    {
                        "id": d.id,
                        "filename": d.filename,
                        "size_bytes": d.size_bytes,
                        "chunk_count": d.chunk_count,
                        "created_at": d.created_at,
                    }
                    for d in docs
                ],
                "created_at": src.created_at,
            }
        )
    return out


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_source(
    workspace_id: str,
    payload: KnowledgeSourceCreateRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    src = KnowledgeSource(
        workspace_id=workspace_id,
        name=payload.name.strip(),
        description=payload.description.strip(),
    )
    db.add(src)
    await db.commit()
    await db.refresh(src)
    return {
        "id": src.id,
        "workspace_id": src.workspace_id,
        "name": src.name,
        "description": src.description,
        "document_count": 0,
        "chunk_count": 0,
        "documents": [],
        "created_at": src.created_at,
    }


@router.delete("/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_source(
    workspace_id: str,
    source_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> None:
    src = await _get_source_or_404(db, workspace_id, source_id)
    await db.delete(src)
    await db.commit()


@router.post("/{source_id}/documents", status_code=status.HTTP_201_CREATED)
async def upload_document(
    workspace_id: str,
    source_id: str,
    file: UploadFile = File(...),
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await _get_source_or_404(db, workspace_id, source_id)
    raw = await file.read()
    filename = file.filename or "document.txt"

    try:
        text = extract_text(filename, raw)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    upload_dir = Path(get_settings().knowledge_upload_dir) / workspace_id / source_id
    upload_dir.mkdir(parents=True, exist_ok=True)
    safe_name = Path(filename).name
    storage_path = upload_dir / safe_name
    storage_path.write_bytes(raw)

    chunks = chunk_text(text)
    doc = KnowledgeDocument(
        source_id=source_id,
        filename=safe_name,
        content_type=file.content_type or "text/plain",
        size_bytes=len(raw),
        chunk_count=len(chunks),
        storage_path=str(storage_path),
    )
    db.add(doc)
    await db.flush()

    for idx, piece in enumerate(chunks):
        db.add(
            DocumentChunk(
                source_id=source_id,
                document_id=doc.id,
                chunk_index=idx,
                content=piece,
                embedding=embed_text(piece),
                token_count=max(1, len(piece.split())),
            )
        )
    await db.commit()
    await db.refresh(doc)
    return {
        "id": doc.id,
        "source_id": source_id,
        "filename": doc.filename,
        "size_bytes": doc.size_bytes,
        "chunk_count": doc.chunk_count,
        "created_at": doc.created_at,
    }


@router.get("/{source_id}/documents/{doc_id}/chunks")
async def list_chunks(
    workspace_id: str,
    source_id: str,
    doc_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    await _get_source_or_404(db, workspace_id, source_id)
    res = await db.execute(
        select(DocumentChunk)
        .where(DocumentChunk.source_id == source_id, DocumentChunk.document_id == doc_id)
        .order_by(DocumentChunk.chunk_index.asc())
    )
    return [
        {
            "id": c.id,
            "chunk_index": c.chunk_index,
            "content": c.content,
            "token_count": c.token_count,
        }
        for c in res.scalars().all()
    ]


@router.delete("/{source_id}/documents/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    workspace_id: str,
    source_id: str,
    doc_id: str,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
    db: AsyncSession = Depends(get_db),
) -> None:
    await _get_source_or_404(db, workspace_id, source_id)
    res = await db.execute(
        select(KnowledgeDocument).where(
            KnowledgeDocument.id == doc_id, KnowledgeDocument.source_id == source_id
        )
    )
    doc = res.scalar_one_or_none()
    if doc:
        await db.delete(doc)
        await db.commit()


@router.post("/{source_id}/search")
async def semantic_search(
    workspace_id: str,
    source_id: str,
    payload: KnowledgeSearchRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.VIEWER)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    await _get_source_or_404(db, workspace_id, source_id)
    return await search_knowledge_sources(db, [source_id], payload.query, top_k=payload.top_k)
