import pytest


async def _register(client, email: str, name: str, workspace_name: str | None = None):
    payload = {"email": email, "password": "Password123!", "full_name": name}
    if workspace_name:
        payload["workspace_name"] = workspace_name
    resp = await client.post("/api/v1/auth/register", json=payload)
    assert resp.status_code == 201, resp.text
    return resp.json()


def _auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_health_check(client):
    resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["database"] == "connected"


@pytest.mark.asyncio
async def test_register_login_refresh_and_profile(client):
    session = await _register(client, "alice@relayflow.dev", "Alice Chen", "Acme Ops")
    token = session["tokens"]["access_token"]
    refresh = session["tokens"]["refresh_token"]

    # Duplicate register rejected
    dup = await client.post(
        "/api/v1/auth/register",
        json={"email": "alice@relayflow.dev", "password": "Password123!", "full_name": "Alice 2"},
    )
    assert dup.status_code == 409

    # Login succeeds
    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "alice@relayflow.dev", "password": "Password123!"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["default_workspace_id"] == session["default_workspace_id"]

    # Bad password rejected
    bad_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "alice@relayflow.dev", "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401

    # Refresh succeeds
    ref_resp = await client.post("/api/v1/auth/refresh", json={"refresh_token": refresh})
    assert ref_resp.status_code == 200
    assert "access_token" in ref_resp.json()

    # Profile update
    me_resp = await client.patch(
        "/api/v1/auth/me",
        json={"full_name": "Alice K. Chen"},
        headers=_auth_headers(token),
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["full_name"] == "Alice K. Chen"


@pytest.mark.asyncio
async def test_workspace_rbac_isolation_and_audit(client):
    alice = await _register(client, "alice@relayflow.dev", "Alice Chen", "Acme Ops")
    bob = await _register(client, "bob@relayflow.dev", "Bob Diaz", "Bob Lab")

    alice_token = alice["tokens"]["access_token"]
    bob_token = bob["tokens"]["access_token"]
    ws_id = alice["default_workspace_id"]

    # Bob cannot access Alice's workspace
    denied = await client.get(f"/api/v1/workspaces/{ws_id}", headers=_auth_headers(bob_token))
    assert denied.status_code == 403

    # Alice invites Bob as viewer
    invite = await client.post(
        f"/api/v1/workspaces/{ws_id}/members",
        json={"email": "bob@relayflow.dev", "role": "viewer"},
        headers=_auth_headers(alice_token),
    )
    assert invite.status_code == 201
    bob_member_id = invite.json()["id"]

    # Bob can read workspace, cannot update settings or view audit logs
    assert (
        await client.get(f"/api/v1/workspaces/{ws_id}", headers=_auth_headers(bob_token))
    ).status_code == 200
    assert (
        await client.patch(
            f"/api/v1/workspaces/{ws_id}",
            json={"name": "Hijacked"},
            headers=_auth_headers(bob_token),
        )
    ).status_code == 403
    assert (
        await client.get(
            f"/api/v1/workspaces/{ws_id}/audit-logs", headers=_auth_headers(bob_token)
        )
    ).status_code == 403

    # Alice promotes Bob to admin -> Bob can update workspace
    promo = await client.patch(
        f"/api/v1/workspaces/{ws_id}/members/{bob_member_id}",
        json={"role": "admin"},
        headers=_auth_headers(alice_token),
    )
    assert promo.status_code == 200
    assert promo.json()["role"] == "admin"

    upd = await client.patch(
        f"/api/v1/workspaces/{ws_id}",
        json={"name": "Acme Automation"},
        headers=_auth_headers(bob_token),
    )
    assert upd.status_code == 200
    assert upd.json()["name"] == "Acme Automation"

    # Audit logs recorded
    logs = await client.get(
        f"/api/v1/workspaces/{ws_id}/audit-logs", headers=_auth_headers(alice_token)
    )
    assert logs.status_code == 200
    actions = [entry["action"] for entry in logs.json()]
    assert "auth.register" in actions
    assert "workspace.member_add" in actions
    assert "workspace.member_role_update" in actions
    assert "workspace.update" in actions
