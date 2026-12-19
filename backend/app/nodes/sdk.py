from abc import ABC, abstractmethod
from typing import TYPE_CHECKING, Any, Literal

from pydantic import BaseModel, Field

if TYPE_CHECKING:
    from app.engine.context import ExecutionContext


class PortDef(BaseModel):
    name: str
    label: str


class ConfigFieldDef(BaseModel):
    key: str
    label: str
    type: Literal["text", "textarea", "select", "json", "boolean", "number"] = "text"
    options: list[str] | None = None
    placeholder: str | None = None


class NodeMetadata(BaseModel):
    type: str
    version: int = 1
    name: str
    description: str
    category: Literal["trigger", "integration", "transform", "logic", "code", "database", "ai"]
    icon: str = "circle-dot"
    colorToken: Literal["emerald", "amber", "rose", "slate"] = "slate"
    inputs: list[PortDef] = Field(default_factory=list)
    outputs: list[PortDef] = Field(default_factory=list)
    credentialTypes: list[str] = Field(default_factory=list)
    defaultConfig: dict[str, Any] = Field(default_factory=dict)
    configFields: list[ConfigFieldDef] = Field(default_factory=list)


class NodeExecutionResult(BaseModel):
    items_by_output: dict[str, list[dict[str, Any]]]
    metadata: dict[str, Any] = Field(default_factory=dict)


class BaseNode(ABC):
    metadata: NodeMetadata

    @abstractmethod
    async def execute(
        self,
        ctx: "ExecutionContext",
        config: dict[str, Any],
        items: list[dict[str, Any]],
    ) -> NodeExecutionResult:
        """Execute node logic on incoming items and return outputs keyed by handle name."""
