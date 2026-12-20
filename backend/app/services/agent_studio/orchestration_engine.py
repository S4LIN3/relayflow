"""Dual-mode Agent Orchestration Engine (Classic topic routing + Generative ReAct loop with RAG, tools & HITL)."""
from __future__ import annotations

import re
import time
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.agent_studio import (
    Agent,
    AgentTool,
    AgentTopic,
    ChatMessage,
    Conversation,
    ExecutionTrace,
)
from app.services.agent_studio.embeddings import search_knowledge_sources
from app.services.agent_studio.llm_client import generate_completion
from app.services.agent_studio.tool_executor import execute_tool

_MATH_EXTRACT = re.compile(r"([0-9]+(?:\.[0-9]+)?\s*[\+\-\*/]\s*[0-9]+(?:\.[0-9]+)?(?:\s*[\+\-\*/]\s*[0-9]+(?:\.[0-9]+)?)*)")


def _match_topic(topics: list[AgentTopic], message: str) -> AgentTopic | None:
    lower = message.lower()
    best: tuple[int, AgentTopic] | None = None
    for topic in topics:
        if not topic.is_active:
            continue
        score = 0
        for phrase in topic.trigger_phrases or []:
            p = str(phrase).strip().lower()
            if p and p in lower:
                score += len(p)
        if score > 0 and (best is None or score > best[0]):
            best = (score, topic)
    return best[1] if best else None


async def process_message(
    db: AsyncSession,
    *,
    agent: Agent,
    message: str,
    conversation_id: str | None = None,
    channel: str = "playground",
    approval_granted: bool | None = None,
    session_variables: dict[str, Any] | None = None,
) -> dict[str, Any]:
    started_perf = time.perf_counter()
    steps: list[dict[str, Any]] = []

    conv: Conversation | None = None
    if conversation_id:
        res = await db.execute(
            select(Conversation).where(
                Conversation.id == conversation_id,
                Conversation.workspace_id == agent.workspace_id,
                Conversation.agent_id == agent.id,
            )
        )
        conv = res.scalar_one_or_none()

    if conv is None:
        conv = Conversation(
            workspace_id=agent.workspace_id,
            agent_id=agent.id,
            channel=channel,
            session_variables=session_variables or {},
        )
        db.add(conv)
        await db.flush()
    elif session_variables:
        merged = dict(conv.session_variables or {})
        merged.update(session_variables)
        conv.session_variables = merged

    # Handle Human-in-the-Loop approval resume
    if conv.pending_approval is not None and approval_granted is not None:
        pending = conv.pending_approval
        conv.pending_approval = None
        if approval_granted:
            reply_text = pending.get("draft_reply") or "Approved action completed."
            steps.append(
                {
                    "type": "human_approval",
                    "name": "HITL Gate",
                    "status": "approved",
                    "detail": "Operator approved pending action.",
                    "duration_ms": 1,
                }
            )
        else:
            reply_text = "Action rejected by human reviewer. No changes were executed."
            steps.append(
                {
                    "type": "human_approval",
                    "name": "HITL Gate",
                    "status": "rejected",
                    "detail": "Operator rejected pending action.",
                    "duration_ms": 1,
                }
            )
        db.add(ChatMessage(conversation_id=conv.id, role="assistant", content=reply_text, meta={"hitl": True}))
        total_ms = int((time.perf_counter() - started_perf) * 1000)
        trace = ExecutionTrace(
            conversation_id=conv.id,
            agent_id=agent.id,
            status="succeeded" if approval_granted else "rejected",
            steps=steps,
            duration_ms=total_ms,
        )
        db.add(trace)
        await db.commit()
        return {
            "conversation_id": conv.id,
            "reply": reply_text,
            "pending_approval": None,
            "session_variables": conv.session_variables,
            "trace": {"id": trace.id, "status": trace.status, "steps": steps, "duration_ms": total_ms},
        }

    # Record user message
    db.add(ChatMessage(conversation_id=conv.id, role="user", content=message, meta={}))
    await db.flush()

    reply_text = ""
    pending_approval_payload: dict[str, Any] | None = None
    trace_status = "succeeded"

    # Classic Mode: match topic trigger phrases first
    if agent.orchestration_mode == "classic":
        t0 = time.perf_counter()
        topics_res = await db.execute(select(AgentTopic).where(AgentTopic.agent_id == agent.id))
        topics = list(topics_res.scalars().all())
        matched = _match_topic(topics, message)
        if matched is not None:
            conv.active_topic_id = matched.id
            wf = matched.workflow_definition or {}
            reply_text = str(wf.get("response") or f"Matched topic '{matched.name}': {matched.description}")
            steps.append(
                {
                    "type": "topic_match",
                    "name": matched.name,
                    "status": "succeeded",
                    "detail": f"Matched trigger phrase for topic '{matched.name}'.",
                    "duration_ms": int((time.perf_counter() - t0) * 1000),
                }
            )
        else:
            steps.append(
                {
                    "type": "topic_match",
                    "name": "Router",
                    "status": "fallback",
                    "detail": "No classic topic phrase matched; falling back to LLM completion.",
                    "duration_ms": int((time.perf_counter() - t0) * 1000),
                }
            )

    # Generative Mode (or Classic fallback)
    if not reply_text:
        rag_hits: list[dict[str, Any]] = []
        if agent.linked_knowledge_ids:
            t0 = time.perf_counter()
            rag_hits = await search_knowledge_sources(db, agent.linked_knowledge_ids, message, top_k=3)
            steps.append(
                {
                    "type": "rag_search",
                    "name": "Knowledge Base Search",
                    "status": "succeeded",
                    "detail": f"Retrieved {len(rag_hits)} chunk(s).",
                    "hits": rag_hits,
                    "duration_ms": int((time.perf_counter() - t0) * 1000),
                }
            )

        tool_outputs: list[dict[str, Any]] = []
        if agent.linked_tool_ids:
            t_res = await db.execute(
                select(AgentTool).where(
                    AgentTool.id.in_(agent.linked_tool_ids),
                    AgentTool.workspace_id == agent.workspace_id,
                )
            )
            tools = list(t_res.scalars().all())
            for tool in tools[: max(1, agent.max_steps)]:
                t0 = time.perf_counter()
                should_run = False
                params: dict[str, Any] = {}
                if tool.tool_type == "math":
                    m = _MATH_EXTRACT.search(message)
                    if m:
                        should_run = True
                        params["expression"] = m.group(1)
                elif tool.tool_type == "datetime":
                    if any(k in message.lower() for k in ("time", "date", "today", "now")):
                        should_run = True
                elif tool.name.lower() in message.lower():
                    should_run = True

                if should_run:
                    try:
                        res_obj = await execute_tool(tool.tool_type, tool.config or {}, params)
                        tool_outputs.append({"name": tool.name, **res_obj})
                        steps.append(
                            {
                                "type": "tool_call",
                                "name": tool.name,
                                "status": "succeeded",
                                "detail": str(res_obj.get("result"))[:160],
                                "duration_ms": int((time.perf_counter() - t0) * 1000),
                            }
                        )
                    except Exception as exc:  # noqa: BLE001
                        steps.append(
                            {
                                "type": "tool_call",
                                "name": tool.name,
                                "status": "failed",
                                "detail": str(exc),
                                "duration_ms": int((time.perf_counter() - t0) * 1000),
                            }
                        )

        hist_res = await db.execute(
            select(ChatMessage)
            .where(ChatMessage.conversation_id == conv.id)
            .order_by(ChatMessage.created_at.asc())
        )
        history = [{"role": m.role, "content": m.content} for m in hist_res.scalars().all()[-12:]]

        t0 = time.perf_counter()
        try:
            llm_resp = await generate_completion(
                db,
                workspace_id=agent.workspace_id,
                provider=agent.model_provider,
                model_name=agent.model_name,
                system_instructions=agent.system_instructions,
                messages=history,
                temperature=agent.temperature,
                credential_id=agent.credential_id,
                rag_context=rag_hits,
                tool_outputs=tool_outputs,
            )
            reply_text = str(llm_resp.get("content", ""))
            steps.append(
                {
                    "type": "llm_generation",
                    "name": f"{agent.model_provider}:{agent.model_name}",
                    "status": "succeeded",
                    "detail": f"Generated {len(reply_text)} chars.",
                    "duration_ms": int((time.perf_counter() - t0) * 1000),
                }
            )
        except Exception as exc:  # noqa: BLE001
            trace_status = "failed"
            reply_text = f"Agent execution error: {exc}"
            steps.append(
                {
                    "type": "llm_generation",
                    "name": f"{agent.model_provider}:{agent.model_name}",
                    "status": "failed",
                    "detail": str(exc),
                    "duration_ms": int((time.perf_counter() - t0) * 1000),
                }
            )

    # Optional Human-in-the-Loop gate
    if agent.require_human_approval and trace_status == "succeeded":
        pending_approval_payload = {
            "reason": "Human approval required before finalizing agent response.",
            "draft_reply": reply_text,
        }
        conv.pending_approval = pending_approval_payload
        trace_status = "waiting_approval"
        steps.append(
            {
                "type": "human_approval",
                "name": "HITL Gate",
                "status": "waiting",
                "detail": "Paused waiting for operator Approve / Reject.",
                "duration_ms": 0,
            }
        )
        display_reply = "Draft response generated — awaiting human approval before sending."
    else:
        display_reply = reply_text

    db.add(ChatMessage(conversation_id=conv.id, role="assistant", content=display_reply, meta={}))
    total_ms = int((time.perf_counter() - started_perf) * 1000)
    trace = ExecutionTrace(
        conversation_id=conv.id,
        agent_id=agent.id,
        status=trace_status,
        steps=steps,
        duration_ms=total_ms,
    )
    db.add(trace)
    await db.commit()
    await db.refresh(trace)

    return {
        "conversation_id": conv.id,
        "reply": display_reply,
        "pending_approval": pending_approval_payload,
        "session_variables": conv.session_variables,
        "trace": {
            "id": trace.id,
            "status": trace.status,
            "steps": steps,
            "duration_ms": total_ms,
        },
    }
