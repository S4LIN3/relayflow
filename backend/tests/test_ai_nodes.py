import pytest


@pytest.mark.asyncio
async def test_ai_nodes_registered_in_catalog(client):
    resp = await client.get("/api/v1/nodes/catalog")
    assert resp.status_code == 200
    types = {item["type"] for item in resp.json()}
    for expected in [
        "ai.prompt_template",
        "ai.openai",
        "ai.gemini",
        "ai.claude",
        "ai.structured_parser",
        "ai.text_classifier",
    ]:
        assert expected in types


@pytest.mark.asyncio
async def test_ai_prompt_template_structured_parser_and_classifier(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "ai@relayflow.dev", "password": "Password123!", "full_name": "AI User"},
    )
    token = reg.json()["tokens"]["access_token"]
    ws_id = reg.json()["default_workspace_id"]
    headers = {"Authorization": f"Bearer {token}"}

    # Manual -> Prompt Template -> Text Classifier -> Structured Parser (fenced JSON)
    definition = {
        "schemaVersion": "1.0",
        "nodes": [
            {
                "id": "t1",
                "type": "trigger.manual",
                "typeVersion": 1,
                "name": "Start",
                "position": {"x": 0, "y": 0},
                "config": {
                    "samplePayload": {
                        "text": "Need an invoice refund for my last payment",
                        "content": '```json\n{"category": "billing", "priority": "high"}\n```',
                    }
                },
            },
            {
                "id": "p1",
                "type": "ai.prompt_template",
                "typeVersion": 1,
                "name": "Prompt",
                "position": {"x": 240, "y": 0},
                "config": {
                    "systemPrompt": "Classify support ticket.",
                    "userPrompt": "Ticket: {{ $json.text }}",
                },
            },
            {
                "id": "c1",
                "type": "ai.text_classifier",
                "typeVersion": 1,
                "name": "Classify",
                "position": {"x": 480, "y": 0},
                "config": {
                    "inputField": "text",
                    "fallbackLabel": "general",
                    "rules": {
                        "billing": ["invoice", "refund", "payment"],
                        "sales": ["pricing", "demo"],
                    },
                },
            },
            {
                "id": "s1",
                "type": "ai.structured_parser",
                "typeVersion": 1,
                "name": "Parse JSON",
                "position": {"x": 720, "y": 0},
                "config": {"inputField": "content", "requiredKeys": ["category", "priority"]},
            },
        ],
        "edges": [
            {"id": "e1", "source": "t1", "sourceHandle": "out", "target": "p1", "targetHandle": "in"},
            {"id": "e2", "source": "p1", "sourceHandle": "out", "target": "c1", "targetHandle": "in"},
            {"id": "e3", "source": "c1", "sourceHandle": "out", "target": "s1", "targetHandle": "in"},
        ],
        "groups": [],
    }

    wf_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/workflows",
        json={"name": "AI Triage Pipeline", "definition": definition},
        headers=headers,
    )
    wf_id = wf_resp.json()["id"]

    exec_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/workflows/{wf_id}/execute",
        json={},
        headers=headers,
    )
    assert exec_resp.status_code == 201
    body = exec_resp.json()
    assert body["status"] == "succeeded"

    by_id = {r["node_id"]: r for r in body["node_results"]}
    assert by_id["p1"]["output_data"]["out"][0]["prompt"].startswith("Ticket: Need an invoice")
    assert by_id["c1"]["output_data"]["out"][0]["label"] == "billing"
    assert by_id["c1"]["output_data"]["out"][0]["match_score"] == 3
    assert by_id["s1"]["output_data"]["out"][0] == {"category": "billing", "priority": "high"}


@pytest.mark.asyncio
async def test_llm_nodes_require_credential_cleanly(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "llm@relayflow.dev", "password": "Password123!", "full_name": "LLM User"},
    )
    token = reg.json()["tokens"]["access_token"]
    ws_id = reg.json()["default_workspace_id"]
    headers = {"Authorization": f"Bearer {token}"}

    for node_type in ("ai.openai", "ai.gemini", "ai.claude"):
        wf_resp = await client.post(
            f"/api/v1/workspaces/{ws_id}/workflows",
            json={
                "name": f"Missing Key {node_type}",
                "definition": {
                    "schemaVersion": "1.0",
                    "nodes": [
                        {
                            "id": "t1",
                            "type": "trigger.manual",
                            "typeVersion": 1,
                            "name": "Start",
                            "position": {"x": 0, "y": 0},
                            "config": {},
                        },
                        {
                            "id": "llm",
                            "type": node_type,
                            "typeVersion": 1,
                            "name": node_type,
                            "position": {"x": 240, "y": 0},
                            "config": {"prompt": "hi"},
                        },
                    ],
                    "edges": [
                        {"id": "e1", "source": "t1", "sourceHandle": "out", "target": "llm", "targetHandle": "in"}
                    ],
                    "groups": [],
                },
            },
            headers=headers,
        )
        wf_id = wf_resp.json()["id"]
        exec_resp = await client.post(
            f"/api/v1/workspaces/{ws_id}/workflows/{wf_id}/execute",
            json={},
            headers=headers,
        )
        assert exec_resp.status_code == 201
        assert exec_resp.json()["status"] == "failed"
        assert "api key" in exec_resp.json()["error_message"].lower()
