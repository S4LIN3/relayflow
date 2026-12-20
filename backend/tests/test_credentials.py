import pytest


@pytest.mark.asyncio
async def test_credentials_encryption_rotation_and_variable_execution(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "vault@relayflow.dev", "password": "Password123!", "full_name": "Vault User"},
    )
    assert reg.status_code == 201
    token = reg.json()["tokens"]["access_token"]
    ws_id = reg.json()["default_workspace_id"]
    headers = {"Authorization": f"Bearer {token}"}

    # Store credential — plaintext must NEVER appear in API response
    create_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/credentials",
        json={
            "name": "Internal API",
            "type": "bearer",
            "payload": {"token": "super-secret-live-token", "label": "prod"},
        },
        headers=headers,
    )
    assert create_resp.status_code == 201
    body = create_resp.json()
    assert "super-secret-live-token" not in str(body)
    assert body["metadata_preview"]["token"] == "••••••••"
    assert body["metadata_preview"]["label"] == "prod"
    cred_id = body["id"]

    # Rotate credential
    rot_resp = await client.patch(
        f"/api/v1/workspaces/{ws_id}/credentials/{cred_id}",
        json={"payload": {"token": "rotated-secret-value", "label": "prod-v2"}},
        headers=headers,
    )
    assert rot_resp.status_code == 200
    assert rot_resp.json()["rotated_at"] is not None
    assert "rotated-secret-value" not in str(rot_resp.json())

    # Create workspace variable and use it in a workflow execution
    var_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/variables",
        json={"key": "GREETING", "value": "Hello from RelayFlow"},
        headers=headers,
    )
    assert var_resp.status_code == 201

    wf_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/workflows",
        json={
            "name": "Var Test",
            "definition": {
                "schemaVersion": "1.0",
                "nodes": [
                    {
                        "id": "t1",
                        "type": "trigger.manual",
                        "typeVersion": 1,
                        "name": "Start",
                        "position": {"x": 0, "y": 0},
                        "config": {"samplePayload": {"user": "alex"}},
                    },
                    {
                        "id": "s1",
                        "type": "transform.set",
                        "typeVersion": 1,
                        "name": "Compose",
                        "position": {"x": 240, "y": 0},
                        "config": {"keepExisting": True, "values": {"msg": "{{ $vars.GREETING }} {{ $json.user }}"}},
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
    compose = next(r for r in exec_resp.json()["node_results"] if r["node_id"] == "s1")
    assert compose["output_data"]["out"][0]["msg"] == "Hello from RelayFlow alex"

    # Delete credential
    assert (
        await client.delete(f"/api/v1/workspaces/{ws_id}/credentials/{cred_id}", headers=headers)
    ).status_code == 204
