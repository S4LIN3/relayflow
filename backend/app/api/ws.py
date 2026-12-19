import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.engine.events import event_bus

router = APIRouter(tags=["websocket"])


@router.websocket("/ws/executions/{workspace_id}")
async def executions_ws(websocket: WebSocket, workspace_id: str) -> None:
    await websocket.accept()
    queue = event_bus.subscribe(workspace_id)
    try:
        while True:
            try:
                event = await asyncio.wait_for(queue.get(), timeout=25.0)
                await websocket.send_json(event)
            except TimeoutError:
                await websocket.send_json({"type": "heartbeat"})
    except WebSocketDisconnect:
        pass
    finally:
        event_bus.unsubscribe(workspace_id, queue)
