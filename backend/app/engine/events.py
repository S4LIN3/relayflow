"""Lightweight async pub/sub event bus for live execution monitoring."""
from __future__ import annotations

import asyncio
from collections import defaultdict
from typing import Any


class ExecutionEventBus:
    def __init__(self) -> None:
        self._subscribers: dict[str, set[asyncio.Queue[dict[str, Any]]]] = defaultdict(set)

    def subscribe(self, workspace_id: str) -> asyncio.Queue[dict[str, Any]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=100)
        self._subscribers[workspace_id].add(queue)
        return queue

    def unsubscribe(self, workspace_id: str, queue: asyncio.Queue[dict[str, Any]]) -> None:
        subs = self._subscribers.get(workspace_id)
        if subs:
            subs.discard(queue)
            if not subs:
                self._subscribers.pop(workspace_id, None)

    async def publish(self, workspace_id: str, event: dict[str, Any]) -> None:
        subs = list(self._subscribers.get(workspace_id, ()))
        for queue in subs:
            if queue.full():
                try:
                    queue.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            try:
                queue.put_nowait(event)
            except asyncio.QueueFull:
                pass


event_bus = ExecutionEventBus()
