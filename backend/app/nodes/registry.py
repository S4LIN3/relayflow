from typing import Any

from app.nodes.agent_nodes import ALL_AGENT_NODES
from app.nodes.ai_nodes import ALL_AI_NODES
from app.nodes.core_nodes import ALL_CORE_NODES
from app.nodes.integration_nodes import ALL_INTEGRATION_NODES
from app.nodes.sdk import BaseNode


class NodeRegistry:
    def __init__(self) -> None:
        self._nodes: dict[str, BaseNode] = {}

    def register(self, node_cls: type[BaseNode]) -> None:
        instance = node_cls()
        self._nodes[instance.metadata.type] = instance

    def get(self, node_type: str) -> BaseNode | None:
        return self._nodes.get(node_type)

    def list_catalog(self) -> list[dict[str, Any]]:
        return [node.metadata.model_dump() for node in self._nodes.values()]


node_registry = NodeRegistry()
for _cls in [*ALL_CORE_NODES, *ALL_INTEGRATION_NODES, *ALL_AI_NODES, *ALL_AGENT_NODES]:
    node_registry.register(_cls)
