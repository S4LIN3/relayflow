from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class PositionSchema(BaseModel):
    x: float
    y: float


class RetryPolicySchema(BaseModel):
    maxAttempts: int = Field(default=1, ge=1, le=10)
    backoffMs: int = Field(default=0, ge=0, le=300_000)
    strategy: Literal["fixed", "exponential"] = "fixed"


class WorkflowNodeSchema(BaseModel):
    id: str = Field(min_length=1, max_length=120)
    type: str = Field(min_length=1, max_length=120)
    typeVersion: int = Field(default=1, ge=1)
    name: str = Field(min_length=1, max_length=160)
    position: PositionSchema
    config: dict[str, Any] = Field(default_factory=dict)
    credentialRef: str | None = None
    onError: Literal["stop", "continue", "branch"] = "stop"
    retry: RetryPolicySchema = Field(default_factory=RetryPolicySchema)


class WorkflowEdgeSchema(BaseModel):
    id: str = Field(min_length=1, max_length=120)
    source: str = Field(min_length=1, max_length=120)
    sourceHandle: str | None = "out"
    target: str = Field(min_length=1, max_length=120)
    targetHandle: str | None = "in"


class WorkflowSettingsSchema(BaseModel):
    timezone: str = "UTC"
    timeoutSeconds: int = Field(default=300, ge=1, le=86_400)
    errorWorkflowId: str | None = None
    saveExecutionMode: Literal["all", "errors", "none"] = "all"


class WorkflowDefinitionSchema(BaseModel):
    schemaVersion: str = "1.0"
    settings: WorkflowSettingsSchema = Field(default_factory=WorkflowSettingsSchema)
    nodes: list[WorkflowNodeSchema] = Field(default_factory=list)
    edges: list[WorkflowEdgeSchema] = Field(default_factory=list)
    groups: list[dict[str, Any]] = Field(default_factory=list)


class FolderCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class FolderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    name: str
    created_at: datetime


class WorkflowCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = ""
    folder_id: str | None = None
    definition: WorkflowDefinitionSchema | None = None


class WorkflowUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    folder_id: str | None = None
    is_active: bool | None = None
    definition: WorkflowDefinitionSchema | None = None
    save_version: bool = False
    commit_note: str = Field(default="", max_length=240)


class WorkflowSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    folder_id: str | None
    name: str
    description: str
    is_active: bool
    current_version: int
    node_count: int = 0
    created_at: datetime
    updated_at: datetime


class WorkflowDetailResponse(WorkflowSummaryResponse):
    draft_definition: dict[str, Any]


class WorkflowVersionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workflow_id: str
    version_number: int
    commit_note: str
    created_by: str | None
    created_at: datetime
    definition: dict[str, Any]


class WorkflowExportResponse(BaseModel):
    schemaVersion: str = "1.0"
    format: str = "relayflow+n8n"
    name: str
    description: str
    active: bool = False
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    connections: dict[str, Any] = Field(default_factory=dict)
    settings: dict[str, Any] = Field(default_factory=dict)
    definition: dict[str, Any]
    exportedAt: datetime


class WorkflowImportRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = ""
    folder_id: str | None = None
    definition: WorkflowDefinitionSchema | None = None
    nodes: list[dict[str, Any]] | None = None
    connections: dict[str, Any] | None = None
