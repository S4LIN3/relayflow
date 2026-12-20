"""Idempotent demo seed script for RelayFlow.

Creates a ready-to-explore demo account (`demo@relayflow.app` / `demo1234`),
a workspace, a RAG knowledge source with a sample product guide, an AI agent,
and three pre-built workflows:
  1. Webhook -> AI Summarize -> Slack
  2. Cron -> Fetch API -> Filter -> Save to DB
  3. RAG Agent Answer Pipeline

Run from `backend/`:
    python -m app.seed
"""
from __future__ import annotations

import asyncio

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.security import hash_password
from app.db.base import Base
from app.db.session import get_engine, get_session_factory
from app.models.agent_studio import (
    Agent,
    DocumentChunk,
    KnowledgeDocument,
    KnowledgeSource,
)
from app.models.user import User
from app.models.workflow import Folder, Workflow
from app.models.workspace import Workspace, WorkspaceMember
from app.services.agent_studio.embeddings import chunk_text, embed_text

DEMO_EMAIL = "demo@relayflow.app"
DEMO_PASSWORD = "demo1234"
DEMO_WORKSPACE_NAME = "RelayFlow Demo Studio"
DEMO_WORKSPACE_SLUG = "relayflow-demo-studio"

SAMPLE_DOC_CONTENT = """RelayFlow Product & Support Guide

Refund Policy:
Customers on annual or monthly plans may request a full refund within 30 days of purchase.
Contact billing@relayflow.app with your workspace name and invoice ID.

Plans & Pricing:
- Starter (Free): Self-hosted community edition with unlimited local workflows and SQLite/PostgreSQL support.
- Team: Shared workspaces with RBAC (Owner, Admin, Editor, Viewer), encrypted credentials vault, and audit logs.
- Enterprise: Multi-worker Dramatiq clusters on Redis, custom SSO, and priority support.

Security & Credentials:
All API keys and tokens are encrypted at rest with Fernet (AES-128-CBC + HMAC-SHA256) and never returned to the browser.
Outbound HTTP Request nodes enforce SSRF protection to block private/loopback IP ranges.
Expressions inside {{ ... }} are evaluated via a safe Python AST walker — eval() and exec() are never called.
"""


def _build_demo_workflows(agent_id: str, source_id: str) -> list[dict]:
    return [
        {
            "name": "Webhook → AI Summarize → Slack",
            "description": "Receives an inbound webhook payload, formats an AI summary prompt, and posts the result to Slack.",
            "is_active": True,
            "definition": {
                "nodes": [
                    {
                        "id": "n1",
                        "type": "trigger.webhook",
                        "name": "Webhook Trigger",
                        "position": {"x": 80, "y": 140},
                        "config": {"method": "POST", "path": "demo-summarize"},
                    },
                    {
                        "id": "n2",
                        "type": "ai.prompt_template",
                        "name": "Summarize Prompt",
                        "position": {"x": 380, "y": 140},
                        "config": {
                            "template": "Summarize this event in 2 bullet points: {{ $json.message }}"
                        },
                    },
                    {
                        "id": "n3",
                        "type": "integration.slack",
                        "name": "Post to Slack",
                        "position": {"x": 680, "y": 140},
                        "config": {"channel": "#ops-alerts", "text": "{{ $json.rendered }}"},
                    },
                ],
                "edges": [
                    {"id": "e1", "source": "n1", "target": "n2", "sourceHandle": "out", "targetHandle": "in"},
                    {"id": "e2", "source": "n2", "target": "n3", "sourceHandle": "out", "targetHandle": "in"},
                ],
            },
        },
        {
            "name": "Cron → Fetch API → Filter → Save to DB",
            "description": "Polls an external REST API on a schedule, filters high-priority records, and persists them to PostgreSQL.",
            "is_active": True,
            "definition": {
                "nodes": [
                    {
                        "id": "n1",
                        "type": "trigger.schedule",
                        "name": "Every Hour",
                        "position": {"x": 60, "y": 140},
                        "config": {"expression": "0 * * * *", "timezone": "UTC"},
                    },
                    {
                        "id": "n2",
                        "type": "action.http_request",
                        "name": "Fetch Orders API",
                        "position": {"x": 340, "y": 140},
                        "config": {"method": "GET", "url": "https://api.example.com/orders"},
                    },
                    {
                        "id": "n3",
                        "type": "transform.filter",
                        "name": "High Value Only",
                        "position": {"x": 620, "y": 140},
                        "config": {"field": "amount", "operator": "gte", "value": 100},
                    },
                    {
                        "id": "n4",
                        "type": "db.postgresql",
                        "name": "Save to PostgreSQL",
                        "position": {"x": 900, "y": 140},
                        "config": {"query": "INSERT INTO orders (id, amount) VALUES ($1, $2)"},
                    },
                ],
                "edges": [
                    {"id": "e1", "source": "n1", "target": "n2", "sourceHandle": "out", "targetHandle": "in"},
                    {"id": "e2", "source": "n2", "target": "n3", "sourceHandle": "out", "targetHandle": "in"},
                    {"id": "e3", "source": "n3", "target": "n4", "sourceHandle": "out", "targetHandle": "in"},
                ],
            },
        },
        {
            "name": "RAG Agent Answer Pipeline",
            "description": "Retrieves matching chunks from the seeded Product Guide knowledge base and answers with the Support Copilot agent.",
            "is_active": True,
            "definition": {
                "nodes": [
                    {
                        "id": "n1",
                        "type": "trigger.manual",
                        "name": "Manual Trigger",
                        "position": {"x": 80, "y": 140},
                        "config": {
                            "samplePayload": {"question": "What is the refund policy?"}
                        },
                    },
                    {
                        "id": "n2",
                        "type": "ai.knowledge_search",
                        "name": "Search Product Guide",
                        "position": {"x": 380, "y": 140},
                        "config": {
                            "source_id": source_id,
                            "query": "{{ $json.question }}",
                            "top_k": 3,
                        },
                    },
                    {
                        "id": "n3",
                        "type": "ai.agent_run",
                        "name": "Support Copilot",
                        "position": {"x": 680, "y": 140},
                        "config": {
                            "agent_id": agent_id,
                            "message": "{{ $node[\"Manual Trigger\"].json.question }}",
                        },
                    },
                ],
                "edges": [
                    {"id": "e1", "source": "n1", "target": "n2", "sourceHandle": "out", "targetHandle": "in"},
                    {"id": "e2", "source": "n2", "target": "n3", "sourceHandle": "out", "targetHandle": "in"},
                ],
            },
        },
    ]


async def seed_demo(db: AsyncSession) -> None:
    # 1. Demo user
    user = (
        await db.execute(select(User).where(User.email == DEMO_EMAIL))
    ).scalar_one_or_none()
    if user is None:
        user = User(
            email=DEMO_EMAIL,
            password_hash=hash_password(DEMO_PASSWORD),
            full_name="Demo User",
            is_active=True,
        )
        db.add(user)
        await db.flush()

    # 2. Demo workspace + owner membership
    workspace = (
        await db.execute(select(Workspace).where(Workspace.slug == DEMO_WORKSPACE_SLUG))
    ).scalar_one_or_none()
    if workspace is None:
        workspace = Workspace(
            name=DEMO_WORKSPACE_NAME,
            slug=DEMO_WORKSPACE_SLUG,
            owner_id=user.id,
        )
        db.add(workspace)
        await db.flush()

    member = (
        await db.execute(
            select(WorkspaceMember).where(
                WorkspaceMember.workspace_id == workspace.id,
                WorkspaceMember.user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if member is None:
        db.add(WorkspaceMember(workspace_id=workspace.id, user_id=user.id, role="owner"))
        await db.flush()

    # 3. Folder
    folder = (
        await db.execute(
            select(Folder).where(
                Folder.workspace_id == workspace.id,
                Folder.name == "Demo Templates",
            )
        )
    ).scalar_one_or_none()
    if folder is None:
        folder = Folder(workspace_id=workspace.id, name="Demo Templates")
        db.add(folder)
        await db.flush()

    # 4. RAG Knowledge Source + Sample Document + Embedded Chunks
    source = (
        await db.execute(
            select(KnowledgeSource).where(
                KnowledgeSource.workspace_id == workspace.id,
                KnowledgeSource.name == "RelayFlow Product Guide",
            )
        )
    ).scalar_one_or_none()
    if source is None:
        source = KnowledgeSource(
            workspace_id=workspace.id,
            name="RelayFlow Product Guide",
            description="Sample documentation covering refund policy, plans, and security.",
        )
        db.add(source)
        await db.flush()

        chunks = chunk_text(SAMPLE_DOC_CONTENT, chunk_size=600, overlap=100)
        doc = KnowledgeDocument(
            source_id=source.id,
            filename="relayflow_product_guide.md",
            content_type="text/markdown",
            size_bytes=len(SAMPLE_DOC_CONTENT.encode("utf-8")),
            chunk_count=len(chunks),
        )
        db.add(doc)
        await db.flush()

        for idx, piece in enumerate(chunks):
            db.add(
                DocumentChunk(
                    source_id=source.id,
                    document_id=doc.id,
                    chunk_index=idx,
                    content=piece,
                    token_count=len(piece.split()),
                    embedding=embed_text(piece),
                )
            )
        await db.flush()

    # 5. AI Agent linked to the seeded knowledge source
    agent = (
        await db.execute(
            select(Agent).where(
                Agent.workspace_id == workspace.id,
                Agent.name == "Support Copilot",
            )
        )
    ).scalar_one_or_none()
    if agent is None:
        agent = Agent(
            workspace_id=workspace.id,
            created_by=user.id,
            name="Support Copilot",
            description="Answers product, billing, and security questions from the RelayFlow Product Guide.",
            status="active",
            orchestration_mode="generative",
            model_provider="demo",
            model_name="relayflow-demo-v1",
            system_instructions=(
                "Answer concisely using retrieved knowledge base chunks. "
                "If the answer is not in the guide, say so clearly."
            ),
            linked_knowledge_ids=[source.id],
        )
        db.add(agent)
        await db.flush()

    # 6. Three ready-to-run workflows
    for spec in _build_demo_workflows(agent.id, source.id):
        existing = (
            await db.execute(
                select(Workflow).where(
                    Workflow.workspace_id == workspace.id,
                    Workflow.name == spec["name"],
                )
            )
        ).scalar_one_or_none()
        if existing is None:
            db.add(
                Workflow(
                    workspace_id=workspace.id,
                    folder_id=folder.id,
                    created_by=user.id,
                    name=spec["name"],
                    description=spec["description"],
                    is_active=spec["is_active"],
                    draft_definition=spec["definition"],
                )
            )

    await db.commit()
    print(f"Seeded demo account: {DEMO_EMAIL} / {DEMO_PASSWORD} (workspace: {workspace.name})")


async def main() -> None:
    settings = get_settings()
    if settings.database_url.startswith("sqlite"):
        async with get_engine().begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    async with get_session_factory()() as db:
        await seed_demo(db)


if __name__ == "__main__":
    asyncio.run(main())
