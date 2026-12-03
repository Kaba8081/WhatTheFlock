"""`/ws` endpoint: thin glue between transport (`net`) and game logic (`game`)."""

import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sheep_protocol import (
    Inputs,
    PlayAgain,
    ProtocolError,
    RoundEnd,
    State,
    decode_client,
)

from sheep_server import settings
from sheep_server.game.match import Match
from sheep_server.game.models import GuesserMode, Player
from sheep_server.game.round_run import RoundRun, StreamError
from sheep_server.game.uploads import played_rounds
from sheep_server.net.frames import recv_frame, reject, send, warn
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
            await run_match(ws, player, hello.guesser_mode)
        else:
            # TODO: relay state / guesses (rooms).
            while await recv_frame(ws) is not None:
                pass

    except WebSocketDisconnect:
        pass


async def run_match(
    ws: WebSocket, player: Player, guesser_mode: GuesserMode | None
) -> None:
    """One match per socket: rounds repeat for as long as the client sends `play_again`."""
    match = Match()
    match.request_guesser(guesser_mode)
    while True:
        rnd = match.next_round()
        await send(ws, rnd.start_for(player.role))
        run = RoundRun(rnd, guesser=match.guesser)
        end = await stream_round(ws, run)
        if end is None:
            return
        # off the event loop: the dynamic guesser trains here
        update = await asyncio.to_thread(match.finish_round, run, end)
        if update is not None:
            await send(ws, update)
        # After a guess the client may still have state/inputs in flight.
        again = await wait_play_again(ws, drain_stream=end.reason == "guess")
        if again is None:
            return
        match.request_guesser(again.guesser_mode)


async def stream_round(ws: WebSocket, run: RoundRun) -> RoundEnd | None:
    """
    Check one round's stream. The `RoundEnd` if it ended normally,
    None if the socket is finished.
    """
    while True:
        try:
            async with asyncio.timeout(settings.WATCHDOG_S):
                data = await recv_frame(ws)
        except TimeoutError:  # watchdog: the client went silent
            await send(ws, run.abort())
            await ws.close()
            return None
        if data is None:  # client left; nobody to tell
            return None

        try:
            match decode_client(data):
                case State() as m:
                    out = run.on_state(m)
                case Inputs() as m:
                    run.on_inputs(m)
                    out = []
                case PlayAgain():
                    await warn(
                        ws, "bad_message", "play_again is only valid between rounds"
                    )
                    continue
                case m:
                    raise StreamError(f"unexpected {m.type} during round")
        except (ProtocolError, StreamError) as e:
            await reject(ws, "bad_message", str(e))
            return None

        # Before sending: the client uploads the round as soon as it sees `round_end`.
        if out and isinstance(out[-1], RoundEnd):
            played_rounds.add(run.rnd, out[-1])
        for msg in out:
            await send(ws, msg)
        if out and isinstance(out[-1], RoundEnd):
            return out[-1]


async def wait_play_again(
    ws: WebSocket, drain_stream: bool = False
) -> PlayAgain | None:
    """
    The `play_again` message, None if the socket is finished.
    No timeout here: the player is reading the result screen.
    `drain_stream`: drop `state` / `inputs` frames the client sent before it saw `round_end`.
    """
    while True:
        data = await recv_frame(ws)
        if data is None:
            return None
        try:
            msg = decode_client(data)
        except ProtocolError as e:
            await reject(ws, "bad_message", f"invalid frame: {e}")
            return None
        if drain_stream and isinstance(msg, (State, Inputs)):
            continue
        if not isinstance(msg, PlayAgain):
            await reject(ws, "bad_message", f"expected play_again, got {msg.type}")
            return None
        return msg
