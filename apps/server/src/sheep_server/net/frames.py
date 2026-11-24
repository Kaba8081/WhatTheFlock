"""WebSocket frame helpers: one binary frame == one protocol message."""

from typing import Literal

from fastapi import WebSocket
from sheep_protocol import ServerError, ServerMessage, encode

CLOSE_UNSUPPORTED = 1003
CLOSE_POLICY = 1008

ErrorCode = Literal["protocol_mismatch", "sim_mismatch", "bad_message"]


async def recv_frame(ws: WebSocket) -> bytes | None:
    """Next binary frame. None if the client left or sent a text frame."""
    msg = await ws.receive()

    if msg["type"] == "websocket.disconnect":
        return None

    data = msg.get("bytes")
    if data is None:
        await ws.close(code=CLOSE_UNSUPPORTED)
    return data


async def send(ws: WebSocket, msg: ServerMessage) -> None:
    await ws.send_bytes(encode(msg))


async def reject(ws: WebSocket, code: ErrorCode, message: str) -> None:
    """Send a fatal `ServerError`, then close."""
    await send(ws, ServerError(code=code, message=message, fatal=True))
    await ws.close(code=CLOSE_POLICY)


async def warn(ws: WebSocket, code: ErrorCode, message: str) -> None:
    """Send a non-fatal `ServerError`. The socket stays open."""
    await send(ws, ServerError(code=code, message=message, fatal=False))
