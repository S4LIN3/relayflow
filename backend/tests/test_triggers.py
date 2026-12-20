import pytest


@pytest.mark.asyncio
async def test_webhook_ingress_auth_schedule_and_retry(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "trig@relayflow.dev", "password": "Password123!", "full_name": "Trigger User"},
    )
    assert reg.status_code == 201
    token = reg.json()["tokens"]["access_token"]
    ws_id = reg.json()["default_workspace_id"]
    headers = {"Authorization": f"Bearer {token}"}

    # Webhook -> Set(handled=True, email={{ $json.email }})
    definition = {
        "schemaVersion": "1.0",
        "nodes": [
            {
                "id": "wh",
                "type": "trigger.webhook",
                "typeVersion": 1,
                "name": "Webhook",
                "position": {"x": 0, "y": 0},
                "config": {"path": "leads-test", "method": "POST"},
            },
            {
                "id": "set1",
                "type": "transform.set",
                "typeVersion": 1,
                "name": "Tag Lead",
                "position": {"x": 280, "y": 0},
                "config": {"keepExisting": True, "values": {"handled": True}},
            },
        ],
        "edges": [{"id": "e1", "source": "wh", "sourceHandle": "out", "target": "set1", "targetHandle": "in"}],
        "groups": [],
    }
    wf_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/workflows",
        json={"name": "Webhook Flow", "definition": definition},
        headers=headers,
    )
    wf_id = wf_resp.json()["id"]

    # Register webhook with bearer auth
    wh_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/webhooks",
        json={
            "workflow_id": wf_id,
            "path": "leads-test",
            "methods": ["POST"],
            "auth_mode": "bearer",
            "auth_token": "hook-secret",
        },
        headers=headers,
    )
    assert wh_resp.status_code == 201

    # Unauthorized call rejected
    unauth = await client.post("/hooks/leads-test", json={"email": "a@acme.ai"})
    assert unauth.status_code == 401

    # Authorized call triggers execution
    ok = await client.post(
        "/hooks/leads-test",
        json={"email": "a@acme.ai"},
        headers={"Authorization": "Bearer hook-secret"},
    )
    assert ok.status_code == 200
    assert ok.json()["status"] == "succeeded"
    exec_id = ok.json()["execution_id"]

    # Retry execution creates a new run linked to original
    retry_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/executions/{exec_id}/retry",
        headers=headers,
    )
    assert retry_resp.status_code == 201
    assert retry_resp.json()["trigger_type"] == "retry"
    assert retry_resp.json()["status"] == "succeeded"

    # Schedule CRUD
    sched_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/schedules",
        json={"workflow_id": wf_id, "kind": "cron", "expression": "0 * * * *", "timezone": "UTC"},
        headers=headers,
    )
    assert sched_resp.status_code == 201
    sched_id = sched_resp.json()["id"]

    list_sched = await client.get(f"/api/v1/workspaces/{ws_id}/schedules", headers=headers)
    assert list_sched.status_code == 200
    assert len(list_sched.json()) == 1

    del_sched = await client.delete(
        f"/api/v1/workspaces/{ws_id}/schedules/{sched_id}", headers=headers
    )
    assert del_sched.status_code == 204
