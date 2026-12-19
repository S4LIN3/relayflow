"""AI & ML nodes built strictly on the RelayFlow BaseNode SDK.

No changes to the core DAG execution engine are required.
"""
import json
import re
from typing import Any

import httpx

from app.engine.context import ExecutionContext
from app.engine.errors import NodeExecutionError
from app.nodes.sdk import BaseNode, ConfigFieldDef, NodeExecutionResult, NodeMetadata, PortDef

_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL | re.IGNORECASE)


def _require_api_key(ctx: ExecutionContext, provider: str) -> str:
    cred = ctx.credential or {}
    key = cred.get("api_key") or cred.get("token") or cred.get("access_token")
    if not key:
        raise NodeExecutionError(f"{provider} requires an encrypted API key credential.")
    return str(key)


class PromptTemplateNode(BaseNode):
    metadata = NodeMetadata(
        type="ai.prompt_template",
        name="Prompt Template",
        description="Render system and user prompts using {{ $json.* }} and {{ $vars.* }} expressions.",
        category="ai",
        icon="braces",
        colorToken="emerald",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={
            "systemPrompt": "You are a concise automation assistant.",
            "userPrompt": "Summarize this payload: {{ $json.text }}",
        },
        configFields=[
            ConfigFieldDef(key="systemPrompt", label="System Prompt", type="text"),
            ConfigFieldDef(key="userPrompt", label="User Prompt Template", type="text"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        out: list[dict[str, Any]] = []
        for item in items or [{}]:
            system_prompt = str(ctx.resolve(config.get("systemPrompt", ""), item))
            user_prompt = str(ctx.resolve(config.get("userPrompt", ""), item))
            out.append(
                {
                    **item,
                    "system_prompt": system_prompt,
                    "prompt": user_prompt,
                }
            )
        return NodeExecutionResult(items_by_output={"out": out})


class OpenAINode(BaseNode):
    metadata = NodeMetadata(
        type="ai.openai",
        name="OpenAI Chat",
        description="Call OpenAI Chat Completions API and track token usage.",
        category="ai",
        icon="braces",
        colorToken="emerald",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        credentialTypes=["api_key", "bearer"],
        defaultConfig={
            "model": "gpt-4o-mini",
            "systemPrompt": "You are a helpful assistant.",
            "prompt": "{{ $json.prompt }}",
            "temperature": 0.2,
            "maxTokens": 1024,
        },
        configFields=[
            ConfigFieldDef(
                key="model",
                label="Model",
                type="select",
                options=["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "o4-mini"],
            ),
            ConfigFieldDef(key="systemPrompt", label="System Prompt", type="text"),
            ConfigFieldDef(key="prompt", label="Prompt Expression", type="text"),
            ConfigFieldDef(key="temperature", label="Temperature", type="number"),
            ConfigFieldDef(key="maxTokens", label="Max Tokens", type="number"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        api_key = _require_api_key(ctx, "OpenAI")
        model = str(config.get("model", "gpt-4o-mini"))
        temperature = float(config.get("temperature", 0.2))
        max_tokens = int(config.get("maxTokens", 1024))
        out: list[dict[str, Any]] = []

        async with httpx.AsyncClient(timeout=45.0) as client:
            for item in items or [{}]:
                system_prompt = str(ctx.resolve(config.get("systemPrompt", ""), item))
                prompt = str(ctx.resolve(config.get("prompt", ""), item))
                messages: list[dict[str, str]] = []
                if system_prompt:
                    messages.append({"role": "system", "content": system_prompt})
                messages.append({"role": "user", "content": prompt})

                resp = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {api_key}"},
                    json={
                        "model": model,
                        "messages": messages,
                        "temperature": temperature,
                        "max_tokens": max_tokens,
                    },
                )
                if not resp.is_success:
                    raise NodeExecutionError(f"OpenAI API error: {resp.status_code}")
                data = resp.json()
                choice = (data.get("choices") or [{}])[0]
                text = choice.get("message", {}).get("content", "")
                out.append(
                    {
                        "content": text,
                        "model": data.get("model", model),
                        "usage": data.get("usage", {}),
                    }
                )
        return NodeExecutionResult(items_by_output={"out": out})


class GeminiNode(BaseNode):
    metadata = NodeMetadata(
        type="ai.gemini",
        name="Google Gemini",
        description="Generate content using the Gemini REST API with token usage.",
        category="ai",
        icon="braces",
        colorToken="amber",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        credentialTypes=["api_key"],
        defaultConfig={
            "model": "gemini-2.5-flash",
            "prompt": "{{ $json.prompt }}",
            "temperature": 0.2,
        },
        configFields=[
            ConfigFieldDef(
                key="model",
                label="Model",
                type="select",
                options=["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
            ),
            ConfigFieldDef(key="prompt", label="Prompt Expression", type="text"),
            ConfigFieldDef(key="temperature", label="Temperature", type="number"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        api_key = _require_api_key(ctx, "Gemini")
        model = str(config.get("model", "gemini-2.5-flash"))
        temperature = float(config.get("temperature", 0.2))
        out: list[dict[str, Any]] = []

        async with httpx.AsyncClient(timeout=45.0) as client:
            for item in items or [{}]:
                prompt = str(ctx.resolve(config.get("prompt", ""), item))
                resp = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                    params={"key": api_key},
                    json={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {"temperature": temperature},
                    },
                )
                if not resp.is_success:
                    raise NodeExecutionError(f"Gemini API error: {resp.status_code}")
                data = resp.json()
                candidates = data.get("candidates") or [{}]
                parts = candidates[0].get("content", {}).get("parts") or [{}]
                text = parts[0].get("text", "")
                out.append(
                    {
                        "content": text,
                        "model": model,
                        "usage": data.get("usageMetadata", {}),
                    }
                )
        return NodeExecutionResult(items_by_output={"out": out})


class ClaudeNode(BaseNode):
    metadata = NodeMetadata(
        type="ai.claude",
        name="Anthropic Claude",
        description="Call the Anthropic Messages API with encrypted API key auth.",
        category="ai",
        icon="braces",
        colorToken="amber",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        credentialTypes=["api_key"],
        defaultConfig={
            "model": "claude-3-5-sonnet-latest",
            "systemPrompt": "",
            "prompt": "{{ $json.prompt }}",
            "maxTokens": 1024,
        },
        configFields=[
            ConfigFieldDef(
                key="model",
                label="Model",
                type="select",
                options=["claude-3-5-sonnet-latest", "claude-3-5-haiku-latest", "claude-3-opus-latest"],
            ),
            ConfigFieldDef(key="systemPrompt", label="System Prompt", type="text"),
            ConfigFieldDef(key="prompt", label="Prompt Expression", type="text"),
            ConfigFieldDef(key="maxTokens", label="Max Tokens", type="number"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        api_key = _require_api_key(ctx, "Claude")
        model = str(config.get("model", "claude-3-5-sonnet-latest"))
        max_tokens = int(config.get("maxTokens", 1024))
        out: list[dict[str, Any]] = []

        async with httpx.AsyncClient(timeout=45.0) as client:
            for item in items or [{}]:
                prompt = str(ctx.resolve(config.get("prompt", ""), item))
                system_prompt = str(ctx.resolve(config.get("systemPrompt", ""), item))
                body: dict[str, Any] = {
                    "model": model,
                    "max_tokens": max_tokens,
                    "messages": [{"role": "user", "content": prompt}],
                }
                if system_prompt:
                    body["system"] = system_prompt

                resp = await client.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={
                        "x-api-key": api_key,
                        "anthropic-version": "2023-06-01",
                    },
                    json=body,
                )
                if not resp.is_success:
                    raise NodeExecutionError(f"Claude API error: {resp.status_code}")
                data = resp.json()
                blocks = data.get("content") or [{}]
                text = blocks[0].get("text", "")
                out.append(
                    {
                        "content": text,
                        "model": data.get("model", model),
                        "usage": data.get("usage", {}),
                    }
                )
        return NodeExecutionResult(items_by_output={"out": out})


class StructuredOutputParserNode(BaseNode):
    metadata = NodeMetadata(
        type="ai.structured_parser",
        name="Structured Output Parser",
        description="Extract and validate JSON objects from raw or markdown-fenced LLM output.",
        category="ai",
        icon="braces",
        colorToken="slate",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={"inputField": "content", "requiredKeys": []},
        configFields=[
            ConfigFieldDef(key="inputField", label="Source Text Field", type="text"),
            ConfigFieldDef(key="requiredKeys", label="Required Keys (JSON Array)", type="json"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        field = str(config.get("inputField", "content"))
        required = config.get("requiredKeys") or []
        out: list[dict[str, Any]] = []

        for item in items or [{}]:
            raw = item.get(field, "")
            if isinstance(raw, dict):
                parsed = raw
            else:
                text = str(raw).strip()
                fence = _FENCE_RE.search(text)
                if fence:
                    text = fence.group(1).strip()
                try:
                    parsed = json.loads(text)
                except ValueError as exc:
                    raise NodeExecutionError(f"Failed to parse structured JSON output: {exc}") from exc

            if not isinstance(parsed, dict):
                raise NodeExecutionError("Structured output must be a JSON object.")
            missing = [k for k in required if k not in parsed]
            if missing:
                raise NodeExecutionError(f"Missing required output keys: {', '.join(missing)}")
            out.append(parsed)
        return NodeExecutionResult(items_by_output={"out": out})


class TextClassifierNode(BaseNode):
    metadata = NodeMetadata(
        type="ai.text_classifier",
        name="Text Classifier",
        description="Categorize text into labels using configurable keyword rules.",
        category="ai",
        icon="filter",
        colorToken="emerald",
        inputs=[PortDef(name="in", label="In")],
        outputs=[PortDef(name="out", label="Out")],
        defaultConfig={
            "inputField": "text",
            "fallbackLabel": "general",
            "rules": {
                "billing": ["invoice", "refund", "payment", "charge"],
                "security": ["breach", "password", "sso", "oauth"],
                "sales": ["pricing", "enterprise", "demo", "quote"],
            },
        },
        configFields=[
            ConfigFieldDef(key="inputField", label="Input Text Field", type="text"),
            ConfigFieldDef(key="fallbackLabel", label="Fallback Label", type="text"),
            ConfigFieldDef(key="rules", label="Keyword Rules (JSON Map)", type="json"),
        ],
    )

    async def execute(
        self, ctx: ExecutionContext, config: dict[str, Any], items: list[dict[str, Any]]
    ) -> NodeExecutionResult:
        field = str(config.get("inputField", "text"))
        fallback = str(config.get("fallbackLabel", "general"))
        rules = config.get("rules") or {}
        out: list[dict[str, Any]] = []

        for item in items or [{}]:
            text = str(item.get(field, "")).lower()
            best_label = fallback
            best_score = 0
            for label, keywords in rules.items():
                if not isinstance(keywords, list):
                    continue
                score = sum(1 for kw in keywords if str(kw).lower() in text)
                if score > best_score:
                    best_score = score
                    best_label = str(label)
            out.append({**item, "label": best_label, "match_score": best_score})
        return NodeExecutionResult(items_by_output={"out": out})


ALL_AI_NODES: list[type[BaseNode]] = [
    PromptTemplateNode,
    OpenAINode,
    GeminiNode,
    ClaudeNode,
    StructuredOutputParserNode,
    TextClassifierNode,
]
