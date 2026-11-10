"""Main entrypoint for the 'WhatTheFlock' api."""

from fastapi import FastAPI, WebSocket, WebSocketDisconnect

app = FastAPI(title="Sheep Game Server")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    try:
        while True:
            msg = await ws.receive_json()
            if msg.get("type") == "ping":
                await ws.send_json({"type": "pong", "tick": msg.get("tick")})
            else:
                await ws.send_json({"type": "error", "reason": "unknown message type"})
    except WebSocketDisconnect:
        pass