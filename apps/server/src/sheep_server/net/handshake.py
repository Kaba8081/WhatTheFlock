"""First-frame handshake: must be a `Hello` with matching versions."""

from fastapi import WebSocket
from sheep_protocol import (
    PROTOCOL_VERSION,
    SIM_VERSION,
    Hello,
    ProtocolError,
    decode_client,
)

from .frames import recv_frame, reject


async def handshake(ws: WebSocket) -> Hello | None:
    """The accepted `Hello`. None means the client left or was rejected."""
    data = await recv_frame(ws)
    if data is None:
        return None

    try:
        msg = decode_client(data)
    except ProtocolError as e:
        await reject(ws, "bad_message", f"invalid first frame: {e}")
        return None
    if not isinstance(msg, Hello):
        await reject(ws, "bad_message", f"first frame must be hello, got {msg.type}")
        return None

    if msg.protocol_version != PROTOCOL_VERSION:
        await reject(
            ws,
            "protocol_mismatch",
            f"server speaks protocol {PROTOCOL_VERSION}, client {msg.protocol_version}",
        )
        return None
    if msg.sim_version != SIM_VERSION:
        await reject(
            ws,
            "sim_mismatch",
            f"server runs sim {SIM_VERSION}, client {msg.sim_version}",
        )
        return None

    return msg
