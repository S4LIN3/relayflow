"""Workflow bridge nodes connecting RelayFlow workflows to Agent Studio."""
from typing import Any

from sqlalchemy import select

from app.engine.context import ExecutionContext
from app.engine.errors import NodeExecutionError
from app.models.agent_studio import Agent
from app.nodes.sdk import BaseNode, ConfigFieldDef, NodeExecutionResult, NodeMetadata, PortDef
from app.services.agent_studio.embeddings import search_knowledge_sources
from app.services.agent_studio.multi_agent_router import route_multi_agent
from app.services.agent_studio.orchestration_engine import process_message


class KnowledgeSearchNode(BaseNode):
    metadata = NodeMetadata(
        type="ai.knowledge_search",
        name="Knowledge Search (RAG)",
        description="Query a workspace Knowledge Base and return ranked semantic chunks.",
        category="ai",
        icon="book-open",
        colorToken="emerald",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={"sourceId": "", "query": "{{ $json.query }}", "topK": 4},
        configFields=[
            ConfigFieldDef(key="sourceId", label="Knowledge Source ID", type="text"),
            ConfigFieldDef(key="query", label="Query Expression", type="textarea"),
            ConfigFieldDef(key="topK", label="Top K Chunks", type="number"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        if ctx.db is None:
            raise NodeExecutionError("Knowledge Search requires a database session.")
        source_id = str(config.get("sourceId", "")).strip()
        if not source_id:
            raise NodeExecutionError("Knowledge Search requires a 'sourceId'.")
        top_k = int(config.get("topK", 4))
        out: list[dict[str, Any]] = []
        for item in items or [{}]:
            query = str(ctx.resolve(config.get("query", ""), item))
            hits = await search_knowledge_sources(ctx.db, [source_id], query, top_k=top_k)
            out.append({"query": query, "results": hits, "top_match": hits[0] if hits else None})
        return NodeExecutionResult(items_by_output={"out": out})


class AgentRunNode(BaseNode):
    metadata = NodeMetadata(
        type="ai.agent_run",
        name="Run AI Agent",
        description="Execute a workspace Agent Studio agent with full RAG, tools & tracing.",
        category="ai",
        icon="bot",
        colorToken="emerald",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={"agentId": "", "message": "{{ $json.message }}", "conversationId": ""},
        configFields=[
            ConfigFieldDef(key="agentId", label="Agent ID", type="text"),
            ConfigFieldDef(key="message", label="Message Expression", type="textarea"),
            ConfigFieldDef(key="conversationId", label="Conversation ID (optional)", type="text"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        if ctx.db is None:
            raise NodeExecutionError("Run AI Agent requires a database session.")
        agent_id = str(config.get("agentId", "")).strip()
        if not agent_id:
            raise NodeExecutionError("Run AI Agent requires an 'agentId'.")
        res = await ctx.db.execute(
            select(Agent).where(Agent.id == agent_id, Agent.workspace_id == ctx.workspace_id)
        )
        agent = res.scalar_one_or_none()
        if agent is None:
            raise NodeExecutionError(f"Agent '{agent_id}' not found in this workspace.")

        out: list[dict[str, Any]] = []
        for item in items or [{}]:
            msg = str(ctx.resolve(config.get("message", ""), item))
            conv_id = str(ctx.resolve(config.get("conversationId", ""), item)).strip() or None
            result = await process_message(
                ctx.db,
                agent=agent,
                message=msg,
                conversation_id=conv_id,
                channel="workflow",
            )
            out.append(
                {
                    "reply": result["reply"],
                    "conversation_id": result["conversation_id"],
                    "pending_approval": result["pending_approval"],
                    "steps": result["trace"]["steps"],
                }
            )
        return NodeExecutionResult(items_by_output={"out": out})


class MultiAgentDelegateNode(BaseNode):
    metadata = NodeMetadata(
        type="ai.multi_agent_delegate",
        name="Multi-Agent Delegate",
        description="Route a message from a supervisor agent to the best-matching specialist.",
        category="ai",
        icon="network",
        colorToken="amber",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={"supervisorId": "", "message": "{{ $json.message }}"},
        configFields=[
            ConfigFieldDef(key="supervisorId", label="Supervisor Agent ID", type="text"),
            ConfigFieldDef(key="message", label="Message Expression", type="textarea"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        if ctx.db is None:
            raise NodeExecutionError("Multi-Agent Delegate requires a database session.")
        sup_id = str(config.get("supervisorId", "")).strip()
        if not sup_id:
            raise NodeExecutionError("Multi-Agent Delegate requires a 'supervisorId'.")
        res = await ctx.db.execute(
            select(Agent).where(Agent.id == sup_id, Agent.workspace_id == ctx.workspace_id)
        )
        supervisor = res.scalar_one_or_none()
        if supervisor is None:
            raise NodeExecutionError(f"Supervisor agent '{sup_id}' not found.")

        out: list[dict[str, Any]] = []
        for item in items or [{}]:
            msg = str(ctx.resolve(config.get("message", ""), item))
            result = await route_multi_agent(
                ctx.db,
                workspace_id=ctx.workspace_id,
                supervisor=supervisor,
                message=msg,
            )
            out.append(
                {
                    "reply": result["reply"],
                    "delegated_agent": result["delegated_agent"],
                    "trace": result["trace"],
                }
            )
        return NodeExecutionResult(items_by_output={"out": out})


ALL_AGENT_NODES: list[type[BaseNode]] = [
    KnowledgeSearchNode,
    AgentRunNode,
    MultiAgentDelegateNode,
]
