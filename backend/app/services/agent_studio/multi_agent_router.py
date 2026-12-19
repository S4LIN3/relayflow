"""Multi-Agent supervisor → specialist router."""
from __future__ import annotations

import re
import time
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.agent_studio import Agent
from app.services.agent_studio.orchestration_engine import process_message

_WORD_RE = re.compile(r"[a-z0-9]+")


def _stem(word: str) -> str:
    if len(word) > 4 and word.endswith("es"):
        return word[:-2]
    if len(word) > 3 and word.endswith("s"):
        return word[:-1]
    return word


def _score_specialist(specialist: Agent, message: str) -> int:
    msg_tokens = {_stem(w) for w in _WORD_RE.findall(message.lower()) if len(w) > 2}
    spec_tokens = {
        _stem(w)
        for w in _WORD_RE.findall(
            f"{specialist.name} {specialist.description} {specialist.system_instructions}".lower()
        )
        if len(w) > 2
    }
    return len(msg_tokens & spec_tokens)


async def route_multi_agent(
    db: AsyncSession,
    *,
    workspace_id: str,
    supervisor: Agent,
    message: str,
    specialist_ids: list[str] | None = None,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    target_ids = specialist_ids if specialist_ids is not None else (supervisor.specialist_agent_ids or [])

    stmt = select(Agent).where(
        Agent.workspace_id == workspace_id,
        Agent.id != supervisor.id,
    )
    if target_ids:
        stmt = stmt.where(Agent.id.in_(target_ids))

    res = await db.execute(stmt)
    candidates = list(res.scalars().all())

    if not candidates:
        result = await process_message(db, agent=supervisor, message=message, channel="multi_agent")
        return {
            "supervisor_id": supervisor.id,
            "delegated_agent": {"id": supervisor.id, "name": supervisor.name},
            "reason": "No specialist agents attached; handled by supervisor.",
            **result,
        }

    scored = sorted(
        ((_score_specialist(c, message), c) for c in candidates),
        key=lambda pair: pair[0],
        reverse=True,
    )
    best_score, chosen = scored[0]
    routing_ms = int((time.perf_counter() - t0) * 1000)

    result = await process_message(db, agent=chosen, message=message, channel="multi_agent")
    delegation_step = {
        "type": "delegation",
        "name": f"Supervisor → {chosen.name}",
        "status": "succeeded",
        "detail": f"Selected '{chosen.name}' (overlap score={best_score}).",
        "duration_ms": routing_ms,
    }
    trace = result.get("trace") or {"steps": [], "duration_ms": 0}
    trace["steps"] = [delegation_step, *(trace.get("steps") or [])]

    return {
        "supervisor_id": supervisor.id,
        "delegated_agent": {"id": chosen.id, "name": chosen.name},
        "score": best_score,
        "candidates": [{"id": c.id, "name": c.name, "score": s} for s, c in scored],
        **result,
    }
