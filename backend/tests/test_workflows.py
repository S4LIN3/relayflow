import pytest


async def _register(client, email: str, name: str):
    resp = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "Password123!", "full_name": name},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def _headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_node_catalog_endpoint(client):
    resp = await client.get("/api/v1/nodes/catalog")
    assert resp.status_code == 200
    catalog = resp.json()
    types = {item["type"] for item in catalog}
    assert "trigger.webhook" in types
    assert "action.http_request" in types
    assert "logic.if" in types
    assert "transform.set" in types


@pytest.mark.asyncio
async def test_folders_and_workflow_crud_versioning_import_export(client):
    owner = await _register(client, "owner@relayflow.dev", "Owner One")
    viewer = await _register(client, "viewer@relayflow.dev", "Viewer One")
    owner_h = _headers(owner["tokens"]["access_token"])
    viewer_h = _headers(viewer["tokens"]["access_token"])
    ws_id = owner["default_workspace_id"]

    # Invite viewer
    inv = await client.post(
        f"/api/v1/workspaces/{ws_id}/members",
        json={"email": "viewer@relayflow.dev", "role": "viewer"},
        headers=owner_h,
    )
    assert inv.status_code == 201

    # Viewer cannot create workflow
    deny = await client.post(
        f"/api/v1/workspaces/{ws_id}/workflows",
        json={"name": "Blocked"},
        headers=viewer_h,
    )
    assert deny.status_code == 403

    # Create folder
    folder_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/folders",
        json={"name": "Sales Ops"},
        headers=owner_h,
    )
    assert folder_resp.status_code == 201
    folder_id = folder_resp.json()["id"]

    # Create workflow with definition
    definition = {
        "schemaVersion": "1.0",
        "nodes": [
            {
                "id": "node_1",
                "type": "trigger.webhook",
                "typeVersion": 1,
                "name": "Webhook Trigger",
                "position": {"x": 80, "y": 160},
                "config": {"path": "leads", "method": "POST", "authMode": "none"},
            },
            {
                "id": "node_2",
                "type": "logic.if",
                "typeVersion": 1,
                "name": "Enterprise Check",
                "position": {"x": 380, "y": 160},
                "config": {"left": "{{ $json.employees }}", "operator": "gte", "right": "100"},
            },
        ],
        "edges": [
            {
                "id": "edge_1",
                "source": "node_1",
                "sourceHandle": "out",
                "target": "node_2",
                "targetHandle": "in",
            }
        ],
        "groups": [],
    }
    wf_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/workflows",
        json={
            "name": "Lead Enrichment",
            "description": "Enrich inbound leads",
            "folder_id": folder_id,
            "definition": definition,
        },
        headers=owner_h,
    )
    assert wf_resp.status_code == 201
    wf_id = wf_resp.json()["id"]
    assert wf_resp.json()["node_count"] == 2
    assert wf_resp.json()["current_version"] == 1

    # Viewer can read & search workflows
    search_resp = await client.get(
        f"/api/v1/workspaces/{ws_id}/workflows?q=Lead&folder_id={folder_id}",
        headers=viewer_h,
    )
    assert search_resp.status_code == 200
    assert len(search_resp.json()) == 1

    # Update & publish v2
    updated_def = dict(definition)
    updated_def["nodes"] = definition["nodes"][:1]
    updated_def["edges"] = []
    upd = await client.patch(
        f"/api/v1/workspaces/{ws_id}/workflows/{wf_id}",
        json={
            "is_active": True,
            "definition": updated_def,
            "save_version": True,
            "commit_note": "Trimmed IF node",
        },
        headers=owner_h,
    )
    assert upd.status_code == 200
    assert upd.json()["current_version"] == 2
    assert upd.json()["is_active"] is True
    assert upd.json()["node_count"] == 1

    # List versions
    vers = await client.get(
        f"/api/v1/workspaces/{ws_id}/workflows/{wf_id}/versions",
        headers=viewer_h,
    )
    assert vers.status_code == 200
    assert [v["version_number"] for v in vers.json()] == [2, 1]

    # Restore v1 -> becomes v3 with 2 nodes again
    restored = await client.post(
        f"/api/v1/workspaces/{ws_id}/workflows/{wf_id}/versions/1/restore",
        headers=owner_h,
    )
    assert restored.status_code == 200
    assert restored.json()["current_version"] == 3
    assert restored.json()["node_count"] == 2

    # Export JSON
    exported = await client.get(
        f"/api/v1/workspaces/{ws_id}/workflows/{wf_id}/export",
        headers=viewer_h,
    )
    assert exported.status_code == 200
    exp_body = exported.json()
    assert exp_body["schemaVersion"] == "1.0"
    assert len(exp_body["definition"]["nodes"]) == 2

    # Import JSON
    imported = await client.post(
        f"/api/v1/workspaces/{ws_id}/workflows/import",
        json={
            "name": "Imported Lead Flow",
            "description": exp_body["description"],
            "definition": exp_body["definition"],
        },
        headers=owner_h,
    )
    assert imported.status_code == 201
    assert imported.json()["name"] == "Imported Lead Flow"
    assert imported.json()["node_count"] == 2

    # Duplicate
    dup = await client.post(
        f"/api/v1/workspaces/{ws_id}/workflows/{wf_id}/duplicate",
        headers=owner_h,
    )
    assert dup.status_code == 201
    assert dup.json()["is_active"] is False
    assert dup.json()["name"] == "Lead Enrichment (Copy)"

    # Delete
    del_resp = await client.delete(
        f"/api/v1/workspaces/{ws_id}/workflows/{dup.json()['id']}",
        headers=owner_h,
    )
    assert del_resp.status_code == 204
