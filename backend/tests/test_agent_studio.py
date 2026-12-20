import io

import pytest


async def _setup(client, email: str):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "Password123!", "full_name": "Studio User"},
    )
    assert reg.status_code == 201
    token = reg.json()["tokens"]["access_token"]
    ws_id = reg.json()["default_workspace_id"]
    return ws_id, {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_knowledge_upload_chunking_and_search(client):
    ws_id, headers = await _setup(client, "rag@relayflow.dev")

    src = await client.post(
        f"/api/v1/workspaces/{ws_id}/knowledge",
        json={"name": "Support Docs", "description": "Refund and billing policies"},
        headers=headers,
    )
    assert src.status_code == 201
    src_id = src.json()["id"]

    content = (
        "Refund Policy: Enterprise customers receive full refunds within 30 days of purchase. "
        "Please contact billing@acme.ai with your invoice ID.\n\n"
        "Security FAQ: All credentials are encrypted at rest using Fernet."
    ).encode("utf-8")

    upload = await client.post(
        f"/api/v1/workspaces/{ws_id}/knowledge/{src_id}/documents",
        files={"file": ("policy.txt", io.BytesIO(content), "text/plain")},
        headers=headers,
    )
    assert upload.status_code == 201
    assert upload.json()["chunk_count"] >= 1

    search = await client.post(
        f"/api/v1/workspaces/{ws_id}/knowledge/{src_id}/search",
        json={"query": "refund policy invoice", "top_k": 2},
        headers=headers,
    )
    assert search.status_code == 200
    hits = search.json()
    assert len(hits) >= 1
    assert "refund" in hits[0]["content"].lower()


@pytest.mark.asyncio
async def test_agent_classic_generative_rag_tool_and_hitl(client):
    ws_id, headers = await _setup(client, "agent@relayflow.dev")

    # Create math tool
    tool = await client.post(
        f"/api/v1/workspaces/{ws_id}/tools",
        json={"name": "Calculator", "tool_type": "math"},
        headers=headers,
    )
    assert tool.status_code == 201
    tool_id = tool.json()["id"]

    # Create generative demo agent with HITL enabled and math tool attached
    ag = await client.post(
        f"/api/v1/workspaces/{ws_id}/agents",
        json={
            "name": "Concierge",
            "orchestration_mode": "generative",
            "model_provider": "demo",
            "require_human_approval": True,
        },
        headers=headers,
    )
    assert ag.status_code == 201
    agent_id = ag.json()["id"]

    await client.patch(
        f"/api/v1/workspaces/{ws_id}/agents/{agent_id}",
        json={"linked_tool_ids": [tool_id], "system_instructions": "Be concise and accurate."},
        headers=headers,
    )

    # First message should pause for HITL and execute math tool
    chat1 = await client.post(
        f"/api/v1/workspaces/{ws_id}/playground/chat",
        json={"agent_id": agent_id, "message": "What is 15 * 4?"},
        headers=headers,
    )
    assert chat1.status_code == 200
    body1 = chat1.json()
    assert body1["pending_approval"] is not None
    assert "60" in body1["pending_approval"]["draft_reply"]
    conv_id = body1["conversation_id"]

    # Approve pending action
    chat2 = await client.post(
        f"/api/v1/workspaces/{ws_id}/playground/chat",
        json={"agent_id": agent_id, "conversation_id": conv_id, "approval_granted": True},
        headers=headers,
    )
    assert chat2.status_code == 200
    assert chat2.json()["pending_approval"] is None
    assert "60" in chat2.json()["reply"]

    # Classic topic routing
    await client.patch(
        f"/api/v1/workspaces/{ws_id}/agents/{agent_id}",
        json={"orchestration_mode": "classic", "require_human_approval": False},
        headers=headers,
    )
    await client.post(
        f"/api/v1/workspaces/{ws_id}/agents/{agent_id}/topics",
        json={
            "name": "Billing Refund",
            "trigger_phrases": ["refund", "money back"],
            "workflow_definition": {"response": "Refunds are processed within 5 business days."},
        },
        headers=headers,
    )
    classic = await client.post(
        f"/api/v1/workspaces/{ws_id}/playground/chat",
        json={"agent_id": agent_id, "message": "I need a refund please"},
        headers=headers,
    )
    assert classic.status_code == 200
    assert "5 business days" in classic.json()["reply"]

    # Instruction history recorded
    hist = await client.get(
        f"/api/v1/workspaces/{ws_id}/agents/{agent_id}/instructions/history", headers=headers
    )
    assert hist.status_code == 200
    assert len(hist.json()) >= 2


@pytest.mark.asyncio
async def test_multi_agent_publish_widget_and_bridge_nodes(client):
    ws_id, headers = await _setup(client, "multi@relayflow.dev")

    sup = await client.post(
        f"/api/v1/workspaces/{ws_id}/agents",
        json={"name": "Supervisor", "description": "Routes requests"},
        headers=headers,
    )
    billing = await client.post(
        f"/api/v1/workspaces/{ws_id}/agents",
        json={"name": "Billing Specialist", "description": "Handles invoices payments refunds"},
        headers=headers,
    )
    sec = await client.post(
        f"/api/v1/workspaces/{ws_id}/agents",
        json={"name": "Security Specialist", "description": "Handles sso passwords oauth"},
        headers=headers,
    )
    sup_id = sup.json()["id"]
    billing_id = billing.json()["id"]

    routed = await client.post(
        f"/api/v1/workspaces/{ws_id}/multi-agent/route",
        json={
            "supervisor_id": sup_id,
            "message": "Help with my invoice refund",
            "specialist_ids": [billing_id, sec.json()["id"]],
        },
        headers=headers,
    )
    assert routed.status_code == 200
    assert routed.json()["delegated_agent"]["id"] == billing_id

    # Publish & test public API key auth
    dep = await client.post(
        f"/api/v1/workspaces/{ws_id}/agents/{billing_id}/deployments",
        json={"label": "Prod"},
        headers=headers,
    )
    assert dep.status_code == 201
    api_key = dep.json()["api_key"]

    unauth = await client.post(f"/api/v1/publish/chat/{billing_id}", json={"message": "hi"})
    assert unauth.status_code == 401

    pub_ok = await client.post(
        f"/api/v1/publish/chat/{billing_id}",
        json={"message": "hello"},
        headers={"Authorization": f"Bearer {api_key}"},
    )
    assert pub_ok.status_code == 200
    assert "reply" in pub_ok.json()

    # Widget JS endpoint
    widget = await client.get("/widget.js")
    assert widget.status_code == 200
    assert "RelayFlow Assistant" in widget.text

    # Workflow bridge nodes present in dynamic catalog
    catalog = await client.get("/api/v1/nodes/catalog")
    types = {item["type"] for item in catalog.json()}
    assert {"ai.knowledge_search", "ai.agent_run", "ai.multi_agent_delegate"}.issubset(types)
