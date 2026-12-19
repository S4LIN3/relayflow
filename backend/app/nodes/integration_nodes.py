"""Third-party integration nodes built strictly on the RelayFlow BaseNode SDK.

Adding these nodes required zero changes to the DAG execution engine.
"""
import base64
from email.message import EmailMessage
from typing import Any

import httpx

from app.engine.context import ExecutionContext
from app.engine.errors import NodeExecutionError
from app.nodes.sdk import BaseNode, ConfigFieldDef, NodeExecutionResult, NodeMetadata, PortDef


def _require_token(ctx: ExecutionContext, label: str) -> str:
    cred = ctx.credential or {}
    token = cred.get("token") or cred.get("api_key") or cred.get("access_token")
    if not token:
        raise NodeExecutionError(f"{label} requires a configured credential with a token/api_key.")
    return str(token)


class SlackNode(BaseNode):
    metadata = NodeMetadata(
        type="integration.slack",
        name="Slack",
        description="Post a message to a Slack channel using Bot token auth.",
        category="integration",
        icon="globe",
        colorToken="emerald",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        credentialTypes=["bearer", "api_key"],
        defaultConfig={"channel": "#general", "text": "Hello from RelayFlow"},
        configFields=[
            ConfigFieldDef(key="channel", label="Channel ID or Name", type="text", placeholder="#sales"),
            ConfigFieldDef(key="text", label="Message Text", type="text", placeholder="New lead: {{ $json.email }}"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        token = _require_token(ctx, "Slack")
        out: list[dict[str, Any]] = []
        async with httpx.AsyncClient(timeout=15.0) as client:
            for item in items or [{}]:
                channel = str(ctx.resolve(config.get("channel", "#general"), item))
                text = str(ctx.resolve(config.get("text", ""), item))
                resp = await client.post(
                    "https://slack.com/api/chat.postMessage",
                    headers={"Authorization": f"Bearer {token}"},
                    json={"channel": channel, "text": text},
                )
                body = resp.json()
                if not resp.is_success or not body.get("ok"):
                    raise NodeExecutionError(f"Slack API error: {body.get('error', resp.status_code)}")
                out.append({"ok": True, "channel": body.get("channel"), "ts": body.get("ts")})
        return NodeExecutionResult(items_by_output={"out": out})


class DiscordNode(BaseNode):
    metadata = NodeMetadata(
        type="integration.discord",
        name="Discord",
        description="Send a message via a Discord channel webhook URL.",
        category="integration",
        icon="globe",
        colorToken="amber",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        credentialTypes=["api_key", "custom"],
        defaultConfig={"content": "Notification from RelayFlow"},
        configFields=[
            ConfigFieldDef(key="content", label="Message Content", type="text"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        webhook_url = _require_token(ctx, "Discord")
        out: list[dict[str, Any]] = []
        async with httpx.AsyncClient(timeout=15.0) as client:
            for item in items or [{}]:
                content = str(ctx.resolve(config.get("content", ""), item))
                resp = await client.post(webhook_url, json={"content": content})
                if not resp.is_success:
                    raise NodeExecutionError(f"Discord webhook error: {resp.status_code}")
                out.append({"sent": True, "status": resp.status_code})
        return NodeExecutionResult(items_by_output={"out": out})


class TelegramNode(BaseNode):
    metadata = NodeMetadata(
        type="integration.telegram",
        name="Telegram",
        description="Send a message using a Telegram Bot API token.",
        category="integration",
        icon="globe",
        colorToken="emerald",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        credentialTypes=["api_key", "bearer"],
        defaultConfig={"chatId": "", "text": "Alert from RelayFlow"},
        configFields=[
            ConfigFieldDef(key="chatId", label="Chat ID", type="text"),
            ConfigFieldDef(key="text", label="Message Text", type="text"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        token = _require_token(ctx, "Telegram")
        out: list[dict[str, Any]] = []
        async with httpx.AsyncClient(timeout=15.0) as client:
            for item in items or [{}]:
                chat_id = str(ctx.resolve(config.get("chatId", ""), item))
                text = str(ctx.resolve(config.get("text", ""), item))
                resp = await client.post(
                    f"https://api.telegram.org/bot{token}/sendMessage",
                    json={"chat_id": chat_id, "text": text},
                )
                body = resp.json()
                if not resp.is_success or not body.get("ok"):
                    raise NodeExecutionError(f"Telegram API error: {body.get('description', resp.status_code)}")
                out.append({"ok": True, "message_id": body.get("result", {}).get("message_id")})
        return NodeExecutionResult(items_by_output={"out": out})


class GitHubNode(BaseNode):
    metadata = NodeMetadata(
        type="integration.github",
        name="GitHub",
        description="Create issues or fetch repository metadata via GitHub REST API.",
        category="integration",
        icon="git-branch",
        colorToken="slate",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        credentialTypes=["bearer", "api_key"],
        defaultConfig={"operation": "create_issue", "owner": "", "repo": "", "title": "", "body": ""},
        configFields=[
            ConfigFieldDef(key="operation", label="Operation", type="select", options=["create_issue", "get_repo"]),
            ConfigFieldDef(key="owner", label="Owner / Org", type="text"),
            ConfigFieldDef(key="repo", label="Repository", type="text"),
            ConfigFieldDef(key="title", label="Issue Title", type="text"),
            ConfigFieldDef(key="body", label="Issue Body", type="text"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        token = _require_token(ctx, "GitHub")
        op = str(config.get("operation", "create_issue"))
        headers = {
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
        }
        out: list[dict[str, Any]] = []
        async with httpx.AsyncClient(timeout=15.0) as client:
            for item in items or [{}]:
                owner = str(ctx.resolve(config.get("owner", ""), item))
                repo = str(ctx.resolve(config.get("repo", ""), item))
                if op == "get_repo":
                    resp = await client.get(f"https://api.github.com/repos/{owner}/{repo}", headers=headers)
                else:
                    title = str(ctx.resolve(config.get("title", ""), item))
                    body_text = str(ctx.resolve(config.get("body", ""), item))
                    resp = await client.post(
                        f"https://api.github.com/repos/{owner}/{repo}/issues",
                        headers=headers,
                        json={"title": title, "body": body_text},
                    )
                if not resp.is_success:
                    raise NodeExecutionError(f"GitHub API error: {resp.status_code}")
                out.append(resp.json())
        return NodeExecutionResult(items_by_output={"out": out})


class NotionNode(BaseNode):
    metadata = NodeMetadata(
        type="integration.notion",
        name="Notion",
        description="Query a Notion database using an internal integration token.",
        category="integration",
        icon="database",
        colorToken="slate",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        credentialTypes=["bearer", "api_key"],
        defaultConfig={"databaseId": "", "pageSize": 10},
        configFields=[
            ConfigFieldDef(key="databaseId", label="Database ID", type="text"),
            ConfigFieldDef(key="pageSize", label="Page Size", type="number"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        token = _require_token(ctx, "Notion")
        out: list[dict[str, Any]] = []
        async with httpx.AsyncClient(timeout=15.0) as client:
            for item in items or [{}]:
                db_id = str(ctx.resolve(config.get("databaseId", ""), item))
                resp = await client.post(
                    f"https://api.notion.com/v1/databases/{db_id}/query",
                    headers={
                        "Authorization": f"Bearer {token}",
                        "Notion-Version": "2022-06-28",
                    },
                    json={"page_size": int(config.get("pageSize", 10))},
                )
                if not resp.is_success:
                    raise NodeExecutionError(f"Notion API error: {resp.status_code}")
                out.extend(resp.json().get("results", []))
        return NodeExecutionResult(items_by_output={"out": out})


class GoogleSheetsNode(BaseNode):
    metadata = NodeMetadata(
        type="integration.google_sheets",
        name="Google Sheets",
        description="Append a row to a Google Sheet using OAuth 2.0 bearer token.",
        category="integration",
        icon="database",
        colorToken="emerald",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        credentialTypes=["oauth2", "bearer"],
        defaultConfig={"spreadsheetId": "", "range": "Sheet1!A:Z", "values": []},
        configFields=[
            ConfigFieldDef(key="spreadsheetId", label="Spreadsheet ID", type="text"),
            ConfigFieldDef(key="range", label="Range", type="text", placeholder="Sheet1!A:Z"),
            ConfigFieldDef(key="values", label="Row Values (JSON Array)", type="json"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        token = _require_token(ctx, "Google Sheets")
        out: list[dict[str, Any]] = []
        async with httpx.AsyncClient(timeout=15.0) as client:
            for item in items or [{}]:
                sheet_id = str(ctx.resolve(config.get("spreadsheetId", ""), item))
                range_name = str(ctx.resolve(config.get("range", "Sheet1!A:Z"), item))
                row = ctx.resolve(config.get("values") or [], item)
                resp = await client.post(
                    f"https://sheets.googleapis.com/v4/spreadsheets/{sheet_id}/values/{range_name}:append",
                    params={"valueInputOption": "USER_ENTERED"},
                    headers={"Authorization": f"Bearer {token}"},
                    json={"values": [row if isinstance(row, list) else [row]]},
                )
                if not resp.is_success:
                    raise NodeExecutionError(f"Google Sheets API error: {resp.status_code}")
                out.append(resp.json())
        return NodeExecutionResult(items_by_output={"out": out})


class GmailNode(BaseNode):
    metadata = NodeMetadata(
        type="integration.gmail",
        name="Gmail",
        description="Send an email through the Gmail API using OAuth 2.0 bearer auth.",
        category="integration",
        icon="globe",
        colorToken="rose",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        credentialTypes=["oauth2", "bearer"],
        defaultConfig={"to": "", "subject": "", "body": ""},
        configFields=[
            ConfigFieldDef(key="to", label="Recipient Email", type="text"),
            ConfigFieldDef(key="subject", label="Subject", type="text"),
            ConfigFieldDef(key="body", label="Message Body", type="text"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        token = _require_token(ctx, "Gmail")
        out: list[dict[str, Any]] = []
        async with httpx.AsyncClient(timeout=15.0) as client:
            for item in items or [{}]:
                msg = EmailMessage()
                msg["To"] = str(ctx.resolve(config.get("to", ""), item))
                msg["Subject"] = str(ctx.resolve(config.get("subject", ""), item))
                msg.set_content(str(ctx.resolve(config.get("body", ""), item)))
                raw = base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii")
                resp = await client.post(
                    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
                    headers={"Authorization": f"Bearer {token}"},
                    json={"raw": raw},
                )
                if not resp.is_success:
                    raise NodeExecutionError(f"Gmail API error: {resp.status_code}")
                out.append(resp.json())
        return NodeExecutionResult(items_by_output={"out": out})


ALL_INTEGRATION_NODES: list[type[BaseNode]] = [
    SlackNode,
    DiscordNode,
    TelegramNode,
    GitHubNode,
    NotionNode,
    GoogleSheetsNode,
    GmailNode,
]
