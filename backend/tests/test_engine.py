import pytest

from app.core.ssrf import SSRFError, validate_outbound_url
from app.engine.errors import ExpressionError, GraphValidationError
from app.engine.expressions import build_expression_env, evaluate_expression, resolve_value
from app.engine.graph import ExecutionGraph


def test_expression_engine_paths_math_and_safety():
    env = build_expression_env(
        item={"customer": {"email": "vp@acme.ai"}, "employees": 140, "tags": ["vip", "b2b"]},
        node_outputs={"Webhook Trigger": [{"source": "landing"}]},
        variables={"ENV": "prod"},
        execution_meta={"id": "exec_1"},
    )

    assert evaluate_expression("$json.customer.email", env) == "vp@acme.ai"
    assert evaluate_expression("$json.employees * 2", env) == 280
    assert evaluate_expression("$json.tags[0]", env) == "vip"
    assert evaluate_expression('$node["Webhook Trigger"].json.source', env) == "landing"
    assert evaluate_expression("$vars.ENV", env) == "prod"
    assert evaluate_expression("$execution.id", env) == "exec_1"
    assert evaluate_expression("upper($json.customer.email)", env) == "VP@ACME.AI"
    assert resolve_value("Hi {{ $json.customer.email }} ({{ $json.employees }})", env) == (
        "Hi vp@acme.ai (140)"
    )

    # Disallow unsafe access
    with pytest.raises(ExpressionError):
        evaluate_expression("$json.__class__", env)
    with pytest.raises(ExpressionError):
        evaluate_expression("__import__('os').system('id')", env)


def test_ssrf_guard_blocks_internal_targets():
    assert validate_outbound_url("https://8.8.8.8/dns-query") == "https://8.8.8.8/dns-query"

    for bad in [
        "http://127.0.0.1:8000/secret",
        "http://localhost/admin",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.5/internal",
        "http://192.168.1.1/",
        "file:///etc/passwd",
        "ftp://example.com/a",
    ]:
        with pytest.raises(SSRFError):
            validate_outbound_url(bad)


def test_graph_validation_detects_cycles():
    cyclic = {
        "nodes": [{"id": "a", "type": "logic.noop"}, {"id": "b", "type": "logic.noop"}],
        "edges": [
            {"id": "e1", "source": "a", "target": "b"},
            {"id": "e2", "source": "b", "target": "a"},
        ],
    }
    with pytest.raises(GraphValidationError):
        ExecutionGraph(cyclic).topological_order()


@pytest.mark.asyncio
async def test_manual_execution_branching_and_history_api(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "eng@relayflow.dev", "password": "Password123!", "full_name": "Engine User"},
    )
    assert reg.status_code == 201
    token = reg.json()["tokens"]["access_token"]
    ws_id = reg.json()["default_workspace_id"]
    headers = {"Authorization": f"Bearer {token}"}

    # Manual Trigger -> IF (>= 100) -> True: Set(tier="enterprise") | False: Set(tier="smb")
    definition = {
        "schemaVersion": "1.0",
        "nodes": [
            {
                "id": "trig",
                "type": "trigger.manual",
                "typeVersion": 1,
                "name": "Manual Trigger",
                "position": {"x": 0, "y": 100},
                "config": {"samplePayload": {"company": "Acme", "employees": 140, "api_key": "secret-123"}},
            },
            {
                "id": "check",
                "type": "logic.if",
                "typeVersion": 1,
                "name": "Enterprise Check",
                "position": {"x": 280, "y": 100},
                "config": {"left": "{{ $json.employees }}", "operator": "gte", "right": "100"},
            },
            {
                "id": "set_ent",
                "type": "transform.set",
                "typeVersion": 1,
                "name": "Mark Enterprise",
                "position": {"x": 560, "y": 20},
                "config": {"keepExisting": True, "values": {"tier": "enterprise", "label": "{{ upper($json.company) }}"}},
            },
            {
                "id": "set_smb",
                "type": "transform.set",
                "typeVersion": 1,
                "name": "Mark SMB",
                "position": {"x": 560, "y": 200},
                "config": {"keepExisting": True, "values": {"tier": "smb"}},
            },
        ],
        "edges": [
            {"id": "e1", "source": "trig", "sourceHandle": "out", "target": "check", "targetHandle": "in"},
            {"id": "e2", "source": "check", "sourceHandle": "true", "target": "set_ent", "targetHandle": "in"},
            {"id": "e3", "source": "check", "sourceHandle": "false", "target": "set_smb", "targetHandle": "in"},
        ],
        "groups": [],
    }

    wf_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/workflows",
        json={"name": "Lead Tiering", "definition": definition},
        headers=headers,
    )
    assert wf_resp.status_code == 201
    wf_id = wf_resp.json()["id"]

    # Execute -> should follow TRUE branch and mask api_key
    exec_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/workflows/{wf_id}/execute",
        json={},
        headers=headers,
    )
    assert exec_resp.status_code == 201
    body = exec_resp.json()
    assert body["status"] == "succeeded"
    executed_ids = {r["node_id"] for r in body["node_results"]}
    assert executed_ids == {"trig", "check", "set_ent"}

    ent_result = next(r for r in body["node_results"] if r["node_id"] == "set_ent")
    out_item = ent_result["output_data"]["out"][0]
    assert out_item["tier"] == "enterprise"
    assert out_item["label"] == "ACME"
    assert out_item["api_key"] == "••••••••"

    # List & fetch execution history
    list_resp = await client.get(f"/api/v1/workspaces/{ws_id}/executions?workflow_id={wf_id}", headers=headers)
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1

    get_resp = await client.get(f"/api/v1/workspaces/{ws_id}/executions/{body['id']}", headers=headers)
    assert get_resp.status_code == 200
    assert len(get_resp.json()["node_results"]) == 3


@pytest.mark.asyncio
async def test_execution_stop_and_error_records_failure(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "err@relayflow.dev", "password": "Password123!", "full_name": "Error User"},
    )
    token = reg.json()["tokens"]["access_token"]
    ws_id = reg.json()["default_workspace_id"]
    headers = {"Authorization": f"Bearer {token}"}

    definition = {
        "schemaVersion": "1.0",
        "nodes": [
            {
                "id": "trig",
                "type": "trigger.manual",
                "typeVersion": 1,
                "name": "Start",
                "position": {"x": 0, "y": 0},
                "config": {"samplePayload": {"reason": "missing token"}},
            },
            {
                "id": "boom",
                "type": "logic.stop_error",
                "typeVersion": 1,
                "name": "Abort",
                "position": {"x": 260, "y": 0},
                "config": {"message": "Failed: {{ $json.reason }}"},
            },
        ],
        "edges": [{"id": "e1", "source": "trig", "sourceHandle": "out", "target": "boom", "targetHandle": "in"}],
        "groups": [],
    }
    wf_resp = await client.post(
        f"/api/v1/workspaces/{ws_id}/workflows",
        json={"name": "Fail Flow", "definition": definition},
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
    assert body["status"] == "failed"
    assert body["failed_node_id"] == "boom"
    assert body["error_message"] == "Failed: missing token"
