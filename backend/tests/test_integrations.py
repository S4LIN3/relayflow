import pytest


@pytest.mark.asyncio
async def test_integration_nodes_registered_in_catalog(client):
    resp = await client.get("/api/v1/nodes/catalog")
    assert resp.status_code == 200
    types = {item["type"] for item in resp.json()}
    for expected in [
        "integration.slack",
        "integration.discord",
        "integration.telegram",
        "integration.github",
        "integration.notion",
        "integration.google_sheets",
        "integration.gmail",
    ]:
        assert expected in types


@pytest.mark.asyncio
async def test_oauth_providers_and_authorize_url(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "oauth@relayflow.dev", "password": "Password123!", "full_name": "OAuth User"},
    )
    token = reg.json()["tokens"]["access_token"]
    ws_id = reg.json()["default_workspace_id"]
    headers = {"Authorization": f"Bearer {token}"}

    providers_resp = await client.get("/api/v1/oauth/providers")
    assert providers_resp.status_code == 200
    ids = {p["id"] for p in providers_resp.json()}
    assert {"google", "slack", "github", "notion"}.issubset(ids)

    auth_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/oauth/authorize",
        json={
            "provider": "github",
            "client_id": "test-client-id",
            "redirect_uri": "http://localhost:5173/oauth/callback",
        },
        headers=headers,
    )
    assert auth_resp.status_code == 200
    body = auth_resp.json()
    assert body["authorize_url"].startswith("https://github.com/login/oauth/authorize?")
    assert body["state"].startswith(f"{ws_id}:")


@pytest.mark.asyncio
async def test_integration_node_requires_credential_cleanly(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "slack@relayflow.dev", "password": "Password123!", "full_name": "Slack User"},
    )
    token = reg.json()["tokens"]["access_token"]
    ws_id = reg.json()["default_workspace_id"]
    headers = {"Authorization": f"Bearer {token}"}

    wf_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/workflows",
        json={
            "name": "Slack Missing Cred",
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
                        "id": "s1",
                        "type": "integration.slack",
                        "typeVersion": 1,
                        "name": "Notify Slack",
                        "position": {"x": 240, "y": 0},
                        "config": {"channel": "#alerts", "text": "hello"},
                    },
                ],
                "edges": [{"id": "e1", "source": "t1", "sourceHandle": "out", "target": "s1", "targetHandle": "in"}],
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
    assert "credential" in exec_resp.json()["error_message"].lower()
