from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.encryption import mask_secrets
from app.models.audit import AuditLog


async def record_audit(
    db: AsyncSession,
    *,
    action: str,
    resource_type: str,
    workspace_id: str | None = None,
    actor_id: str | None = None,
    resource_id: str | None = None,
    details: dict[str, Any] | None = None,
) -> AuditLog:
    entry = AuditLog(
        workspace_id=workspace_id,
        actor_id=actor_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        details=mask_secrets(details or {}),
    )
    db.add(entry)
    return entry
