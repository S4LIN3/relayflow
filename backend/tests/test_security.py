import jwt
import pytest

from app.core.encryption import decrypt_payload, encrypt_payload, mask_secrets
from app.core.rbac import WorkspaceRole, has_role
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)


def test_password_hashing_and_verification():
    hashed = hash_password("StrongPass123!")
    assert hashed != "StrongPass123!"
    assert verify_password("StrongPass123!", hashed) is True
    assert verify_password("WrongPassword", hashed) is False


def test_jwt_access_and_refresh_tokens():
    access = create_access_token("user-123")
    refresh = create_refresh_token("user-123")

    assert decode_token(access, "access")["sub"] == "user-123"
    assert decode_token(refresh, "refresh")["sub"] == "user-123"

    with pytest.raises(jwt.InvalidTokenError):
        decode_token(access, "refresh")
    with pytest.raises(jwt.InvalidTokenError):
        decode_token(refresh, "access")


def test_encryption_round_trip():
    secret_data = {"api_key": "sk-test-secret", "nested": {"token": "tok_123"}}
    ciphertext = encrypt_payload(secret_data)
    assert b"sk-test-secret" not in ciphertext
    assert decrypt_payload(ciphertext) == secret_data


def test_secret_masking():
    payload = {
        "endpoint": "https://api.example.com",
        "api_key": "sk-12345",
        "headers": {"Authorization": "Bearer abc", "Content-Type": "application/json"},
        "items": [{"client_secret": "xyz", "name": "ok"}],
    }
    masked = mask_secrets(payload)
    assert masked["endpoint"] == "https://api.example.com"
    assert masked["api_key"] == "••••••••"
    assert masked["headers"]["Authorization"] == "••••••••"
    assert masked["headers"]["Content-Type"] == "application/json"
    assert masked["items"][0]["client_secret"] == "••••••••"
    assert masked["items"][0]["name"] == "ok"


def test_rbac_role_hierarchy():
    assert has_role(WorkspaceRole.OWNER, WorkspaceRole.ADMIN) is True
    assert has_role(WorkspaceRole.ADMIN, WorkspaceRole.EDITOR) is True
    assert has_role(WorkspaceRole.EDITOR, WorkspaceRole.VIEWER) is True
    assert has_role(WorkspaceRole.VIEWER, WorkspaceRole.EDITOR) is False
    assert has_role(WorkspaceRole.EDITOR, WorkspaceRole.ADMIN) is False
    assert has_role("unknown", WorkspaceRole.VIEWER) is False
