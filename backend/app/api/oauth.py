"""OAuth 2.0 authorization helper endpoints for third-party integrations."""
import secrets
from typing import Any
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.api.deps import require_workspace_role
from app.core.rbac import WorkspaceRole
from app.models.workspace import WorkspaceMember

router = APIRouter(tags=["oauth"])

OAUTH_PROVIDERS: dict[str, dict[str, Any]] = {
    "google": {
        "name": "Google (Gmail & Sheets)",
        "auth_url": "https://accounts.google.com/o/oauth2/v2/auth",
        "token_url": "https://oauth2.googleapis.com/token",
        "default_scopes": [
            "https://www.googleapis.com/auth/gmail.send",
            "https://www.googleapis.com/auth/spreadsheets",
        ],
    },
    "slack": {
        "name": "Slack",
        "auth_url": "https://slack.com/oauth/v2/authorize",
        "token_url": "https://slack.com/api/oauth.v2.access",
        "default_scopes": ["chat:write", "channels:read"],
    },
    "github": {
        "name": "GitHub",
        "auth_url": "https://github.com/login/oauth/authorize",
        "token_url": "https://github.com/login/oauth/access_token",
        "default_scopes": ["repo", "read:user"],
    },
    "notion": {
        "name": "Notion",
        "auth_url": "https://api.notion.com/v1/oauth/authorize",
        "token_url": "https://api.notion.com/v1/oauth/token",
        "default_scopes": [],
    },
}


class OAuthAuthorizeRequest(BaseModel):
    provider: str
    client_id: str = Field(min_length=1)
    redirect_uri: str = Field(min_length=1)
    scopes: list[str] | None = None


@router.get("/oauth/providers")
async def list_oauth_providers() -> list[dict[str, Any]]:
    return [{"id": k, **v} for k, v in OAUTH_PROVIDERS.items()]


@router.post("/workspaces/{workspace_id}/oauth/authorize")
async def create_oauth_authorize_url(
    workspace_id: str,
    payload: OAuthAuthorizeRequest,
    _membership: WorkspaceMember = Depends(require_workspace_role(WorkspaceRole.EDITOR)),
) -> dict[str, str]:
    provider = OAUTH_PROVIDERS.get(payload.provider.lower())
    if provider is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unsupported OAuth provider '{payload.provider}'",
        )
    state = f"{workspace_id}:{secrets.token_urlsafe(24)}"
    scopes = payload.scopes if payload.scopes is not None else provider["default_scopes"]
    params = {
        "client_id": payload.client_id,
        "redirect_uri": payload.redirect_uri,
        "response_type": "code",
        "state": state,
    }
    if scopes:
        params["scope"] = " ".join(scopes)
    return {
        "provider": payload.provider.lower(),
        "state": state,
        "authorize_url": f"{provider['auth_url']}?{urlencode(params)}",
    }
