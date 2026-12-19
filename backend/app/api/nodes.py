"""Node catalog endpoint backed dynamically by the live BaseNode SDK registry."""
from typing import Any

from fastapi import APIRouter

from app.nodes.registry import node_registry

router = APIRouter(prefix="/nodes", tags=["nodes"])


@router.get("/catalog")
async def get_node_catalog() -> list[dict[str, Any]]:
    return node_registry.list_catalog()
