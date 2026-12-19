"""Document extraction, recursive chunking, deterministic dense embeddings, and cosine similarity."""
from __future__ import annotations

import hashlib
import io
import math
import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models.agent_studio import DocumentChunk, KnowledgeDocument

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def extract_text(filename: str, raw_bytes: bytes) -> str:
    lower = filename.lower()
    if lower.endswith(".pdf"):
        try:
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(raw_bytes))
            return "\n\n".join(page.extract_text() or "" for page in reader.pages).strip()
        except ImportError:
            raise ValueError("Install 'pypdf' to parse PDF documents.")
    if lower.endswith(".docx"):
        try:
            import docx

            doc = docx.Document(io.BytesIO(raw_bytes))
            return "\n".join(p.text for p in doc.paragraphs).strip()
        except ImportError:
            raise ValueError("Install 'python-docx' to parse DOCX documents.")
    # TXT, MD, CSV, JSON, etc.
    return raw_bytes.decode("utf-8", errors="replace").strip()


def chunk_text(text: str, *, chunk_size: int = 600, overlap: int = 100) -> list[str]:
    clean = re.sub(r"\n{3,}", "\n\n", text).strip()
    if not clean:
        return []
    if len(clean) <= chunk_size:
        return [clean]

    chunks: list[str] = []
    start = 0
    while start < len(clean):
        end = min(len(clean), start + chunk_size)
        if end < len(clean):
            # Prefer breaking on paragraph, sentence, or whitespace boundary
            for sep in ("\n\n", "\n", ". ", " "):
                idx = clean.rfind(sep, start + chunk_size // 2, end)
                if idx != -1:
                    end = idx + len(sep)
                    break
        piece = clean[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(clean):
            break
        start = max(end - overlap, start + 1)
    return chunks


def embed_text(text: str, dim: int | None = None) -> list[float]:
    """Deterministic normalized dense hashing embedding (offline, zero external API dependency)."""
    target_dim = dim or get_settings().embedding_dim
    vec = [0.0] * target_dim
    tokens = _TOKEN_RE.findall(text.lower())
    if not tokens:
        return vec

    for tok in tokens:
        digest = hashlib.blake2b(tok.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "little") % target_dim
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign

    # Also add character 3-gram signal for partial/morphological matching
    joined = " ".join(tokens)
    for i in range(max(0, len(joined) - 2)):
        gram = joined[i : i + 3]
        digest = hashlib.blake2b(gram.encode("utf-8"), digest_size=4).digest()
        idx = int.from_bytes(digest, "little") % target_dim
        vec[idx] += 0.25

    norm = math.sqrt(sum(v * v for v in vec))
    if norm > 0:
        vec = [round(v / norm, 6) for v in vec]
    return vec


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=False))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


async def search_knowledge_sources(
    db: AsyncSession,
    source_ids: list[str],
    query: str,
    *,
    top_k: int = 4,
) -> list[dict[str, Any]]:
    if not source_ids or not query.strip():
        return []
    q_vec = embed_text(query)
    q_tokens = set(_TOKEN_RE.findall(query.lower()))

    res = await db.execute(
        select(DocumentChunk, KnowledgeDocument.filename)
        .join(KnowledgeDocument, KnowledgeDocument.id == DocumentChunk.document_id)
        .where(DocumentChunk.source_id.in_(source_ids))
    )
    scored: list[dict[str, Any]] = []
    for chunk, filename in res.all():
        sim = cosine_similarity(q_vec, chunk.embedding or [])
        c_tokens = set(_TOKEN_RE.findall(chunk.content.lower()))
        overlap = len(q_tokens & c_tokens) / max(len(q_tokens), 1)
        combined = round(0.65 * sim + 0.35 * overlap, 4)
        scored.append(
            {
                "chunk_id": chunk.id,
                "source_id": chunk.source_id,
                "document_id": chunk.document_id,
                "filename": filename,
                "chunk_index": chunk.chunk_index,
                "content": chunk.content,
                "score": combined,
            }
        )
    scored.sort(key=lambda item: item["score"], reverse=True)
    return scored[: max(1, min(top_k, 20))]
