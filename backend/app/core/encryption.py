import base64
import hashlib
import json
from typing import Any

from cryptography.fernet import Fernet

from app.config import get_settings

SENSITIVE_KEYS = frozenset({
    "password",
    "secret",
    "token",
    "api_key",
    "apikey",
    "authorization",
    "access_token",
    "refresh_token",
    "client_secret",
    "private_key",
    "bearer",
    "credential",
})


def _get_fernet() -> Fernet:
    settings = get_settings()
    raw_key = settings.credential_encryption_key or settings.secret_key
    digest = hashlib.sha256(raw_key.encode("utf-8")).digest()
    fernet_key = base64.urlsafe_b64encode(digest)
    return Fernet(fernet_key)


def encrypt_payload(data: dict[str, Any]) -> bytes:
    serialized = json.dumps(data, separators=(",", ":")).encode("utf-8")
    return _get_fernet().encrypt(serialized)


def decrypt_payload(ciphertext: bytes) -> dict[str, Any]:
    decrypted = _get_fernet().decrypt(ciphertext)
    return json.loads(decrypted.decode("utf-8"))


def mask_secrets(value: Any) -> Any:
    """Recursively mask sensitive keys in dicts/lists for safe logging and API inspection."""
    if isinstance(value, dict):
        result: dict[str, Any] = {}
        for k, v in value.items():
            lower_k = str(k).lower().replace("-", "_")
            if any(s in lower_k for s in SENSITIVE_KEYS):
                result[k] = "••••••••"
            else:
                result[k] = mask_secrets(v)
        return result
    if isinstance(value, list):
        return [mask_secrets(item) for item in value]
    return value
