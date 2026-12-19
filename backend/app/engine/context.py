from dataclasses import dataclass, field
from typing import Any

from app.engine.expressions import build_expression_env, resolve_value


@dataclass
class ExecutionContext:
    execution_id: str
    workspace_id: str
    workflow_id: str
    trigger_type: str = "manual"
    variables: dict[str, Any] = field(default_factory=dict)
    node_outputs: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    credential: dict[str, Any] | None = None
    db: Any | None = None
    allow_private_urls: bool = False

    def resolve(self, value: Any, item: dict[str, Any] | None = None) -> Any:
        env = build_expression_env(
            item=item or {},
            node_outputs=self.node_outputs,
            variables=self.variables,
            execution_meta={
                "id": self.execution_id,
                "workflow_id": self.workflow_id,
                "workspace_id": self.workspace_id,
                "trigger_type": self.trigger_type,
            },
        )
        return resolve_value(value, env)
