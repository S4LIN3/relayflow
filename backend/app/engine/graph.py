from collections import defaultdict, deque
from typing import Any

from app.engine.errors import GraphValidationError


class ExecutionGraph:
    """Directed acyclic execution graph built from a WorkflowDefinition dict."""

    def __init__(self, definition: dict[str, Any]) -> None:
        self.nodes: dict[str, dict[str, Any]] = {}
        self.outgoing: dict[str, list[dict[str, Any]]] = defaultdict(list)
        self.incoming: dict[str, list[dict[str, Any]]] = defaultdict(list)

        for node in definition.get("nodes") or []:
            node_id = node.get("id")
            if not node_id:
                raise GraphValidationError("Every node must have a non-empty 'id'.")
            if node_id in self.nodes:
                raise GraphValidationError(f"Duplicate node id '{node_id}'.")
            self.nodes[node_id] = node

        for edge in definition.get("edges") or []:
            src = edge.get("source")
            tgt = edge.get("target")
            if src not in self.nodes or tgt not in self.nodes:
                raise GraphValidationError(
                    f"Edge '{edge.get('id')}' references unknown node '{src}' -> '{tgt}'."
                )
            self.outgoing[src].append(edge)
            self.incoming[tgt].append(edge)

    def find_triggers(self) -> list[str]:
        triggers = [
            nid
            for nid, node in self.nodes.items()
            if str(node.get("type", "")).startswith("trigger.")
        ]
        if triggers:
            return triggers
        # Fallback to root nodes with no incoming edges
        return [nid for nid in self.nodes if len(self.incoming[nid]) == 0]

    def topological_order(self) -> list[str]:
        in_degree = {nid: len(self.incoming[nid]) for nid in self.nodes}
        queue = deque(nid for nid, deg in in_degree.items() if deg == 0)
        order: list[str] = []

        while queue:
            current = queue.popleft()
            order.append(current)
            for edge in self.outgoing[current]:
                tgt = edge["target"]
                in_degree[tgt] -= 1
                if in_degree[tgt] == 0:
                    queue.append(tgt)

        if len(order) != len(self.nodes):
            raise GraphValidationError("Workflow graph contains a cycle.")
        return order
