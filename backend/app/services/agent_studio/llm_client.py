"""Unified async chat completion service reading API keys from RelayFlow's Fernet Credential vault."""
from __future__ import annotations

from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.encryption import decrypt_payload
from app.models.credential import Credential


async def _resolve_api_key(db: AsyncSession, workspace_id: str, credential_id: str | None) -> str | None:
    if not credential_id:
        return None
    res = await db.execute(
        select(Credential).where(
            Credential.id == credential_id,
            Credential.workspace_id == workspace_id,
        )
    )
    cred = res.scalar_one_or_none()
    if cred is None:
        return None
    payload = decrypt_payload(cred.encrypted_payload)
    val = payload.get("api_key") or payload.get("token") or payload.get("access_token")
    return str(val) if val else None


async def generate_completion(
    db: AsyncSession,
    *,
    workspace_id: str,
    provider: str,
    model_name: str,
    system_instructions: str,
    messages: list[dict[str, str]],
    temperature: float = 0.3,
    credential_id: str | None = None,
    rag_context: list[dict[str, Any]] | None = None,
    tool_outputs: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    prov = (provider or "demo").lower()
    last_user = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")

    context_block = ""
    if rag_context:
        snippets = "\n".join(
            f"[{i+1}] ({c.get('filename', 'doc')}, score={c.get('score', 0):.2f}): {c.get('content', '')}"
            for i, c in enumerate(rag_context)
        )
        context_block += f"\n\nRelevant Knowledge Base Context:\n{snippets}"
    if tool_outputs:
        t_lines = "\n".join(f"- {t.get('name')}: {t.get('result')}" for t in tool_outputs)
        context_block += f"\n\nTool Results:\n{t_lines}"

    full_system = (system_instructions or "You are a helpful AI assistant.") + context_block

    if prov == "demo":
        parts = [f"Received: \"{last_user}\"."]
        if rag_context:
            top = rag_context[0]
            preview = top["content"][:220].replace("\n", " ")
            parts.append(
                f"Based on knowledge base source ({top.get('filename', 'document')}, score {top.get('score', 0):.2f}): {preview}"
            )
        if tool_outputs:
            parts.append(
                "Tool output: " + "; ".join(f"{t['name']} => {t['result']}" for t in tool_outputs)
            )
        if not rag_context and not tool_outputs:
            parts.append(
                "Running in offline demo mode — attach a knowledge base, tool, or LLM credential (OpenAI, Gemini, Claude, Ollama) for live model responses."
            )
        return {"content": " ".join(parts), "provider": "demo", "model": model_name or "relayflow-demo-v1"}

    if prov == "ollama":
        base = get_settings().ollama_base_url.rstrip("/")
        chat_msgs = [{"role": "system", "content": full_system}, *messages]
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"{base}/api/chat",
                json={"model": model_name or "llama3.2", "messages": chat_msgs, "stream": False},
            )
            resp.raise_for_status()
            data = resp.json()
            return {
                "content": data.get("message", {}).get("content", ""),
                "provider": "ollama",
                "model": model_name,
            }

    api_key = await _resolve_api_key(db, workspace_id, credential_id)
    if not api_key:
        raise ValueError(f"Provider '{prov}' requires a linked encrypted credential in this workspace.")

    async with httpx.AsyncClient(timeout=45.0) as client:
        if prov == "openai":
            resp = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": model_name or "gpt-4o-mini",
                    "messages": [{"role": "system", "content": full_system}, *messages],
                    "temperature": temperature,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            return {
                "content": (data.get("choices") or [{}])[0].get("message", {}).get("content", ""),
                "provider": "openai",
                "model": data.get("model", model_name),
                "usage": data.get("usage", {}),
            }

        if prov == "gemini":
            model = model_name or "gemini-2.5-flash"
            prompt_text = f"{full_system}\n\nUser: {last_user}"
            resp = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                params={"key": api_key},
                json={
                    "contents": [{"parts": [{"text": prompt_text}]}],
                    "generationConfig": {"temperature": temperature},
                },
            )
            resp.raise_for_status()
            data = resp.json()
            parts = ((data.get("candidates") or [{}])[0].get("content", {}).get("parts") or [{}])
            return {
                "content": parts[0].get("text", ""),
                "provider": "gemini",
                "model": model,
                "usage": data.get("usageMetadata", {}),
            }

        if prov == "claude":
            resp = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={"x-api-key": api_key, "anthropic-version": "2023-06-01"},
                json={
                    "model": model_name or "claude-3-5-sonnet-latest",
                    "max_tokens": 1024,
                    "system": full_system,
                    "messages": messages,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            blocks = data.get("content") or [{}]
            return {
                "content": blocks[0].get("text", ""),
                "provider": "claude",
                "model": data.get("model", model_name),
                "usage": data.get("usage", {}),
            }

    raise ValueError(f"Unsupported model provider '{provider}'.")
