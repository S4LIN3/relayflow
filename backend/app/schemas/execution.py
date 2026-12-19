from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ExecuteWorkflowRequest(BaseModel):
    trigger_payload: dict[str, Any] = Field(default_factory=dict)
    definition_override: dict[str, Any] | None = None


class ExecutionNodeResultResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    execution_id: str
    node_id: str
    node_name: str
    node_type: str
    status: str
    attempt: int
    input_data: list[dict[str, Any]]
    output_data: dict[str, list[dict[str, Any]]]
    error_detail: dict[str, Any] | None
    started_at: datetime
    finished_at: datetime | None
    duration_ms: int


class ExecutionSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    workflow_id: str
    workflow_version: int
    trigger_type: str
    status: str
    failed_node_id: str | None
    error_message: str | None
    started_at: datetime
    finished_at: datetime | None
    duration_ms: int | None


class ExecutionDetailResponse(ExecutionSummaryResponse):
    trigger_payload: dict[str, Any]
    node_results: list[ExecutionNodeResultResponse]
