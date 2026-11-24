"""`/ws` endpoint: thin glue between transport (`net`) and game logic (`game`)."""

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from sheep_server.game.match import Match
from sheep_server.game.models import Player
from sheep_server.net.frames import recv_frame, send
from sheep_server.net.handshake import handshake

router = APIRouter()


@router.websocket("/ws")
async def ws_endpoint(ws: WebSocket) -> None:
    await ws.accept()

    try:
        hello = await handshake(ws)
        if hello is None:
            return

        player = Player(role=hello.role, room=hello.room, client_id=hello.client_id)
        await send(ws, player.welcome())

        if player.role == "sheep":
            match = Match()
            await send(ws, match.next_round().start_for(player.role))

        # TODO: relay state / inputs / guesses.
        while await recv_frame(ws) is not None:
            pass

    except WebSocketDisconnect:
        pass
