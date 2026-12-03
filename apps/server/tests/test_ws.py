import numpy as np
import pytest
from fastapi import WebSocketDisconnect
from sheep_protocol import (
    TICK_HZ,
    AiGuess,
    Inputs,
    PlayAgain,
    RoundEnd,
    RoundStart,
    Welcome,
    decode_server,
    encode,
    f32_to_bin,
    make_state,
)

from sheep_protocol.generated.messages import ServerError
from sheep_server import settings


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_sheep_gets_welcome_then_round_start(client, hello):
    with client.websocket_connect("/ws") as ws:
        ws.send_bytes(hello())
        welcome = decode_server(ws.receive_bytes())
        assert isinstance(welcome, Welcome)
        assert (welcome.role, welcome.room) == ("sheep", "r1")

        start = decode_server(ws.receive_bytes())
        assert isinstance(start, RoundStart)
        assert start.round_no == 0
        assert start.tick_hz == TICK_HZ
        assert 0 <= start.seed < 2**32
        assert start.human_idx is not None and 0 <= start.human_idx < start.n_sheep


def test_guesser_gets_welcome_only(client, hello):
    # round_start for guessers arrives with rooms (a later issue)
    with client.websocket_connect("/ws") as ws:
        ws.send_bytes(hello(role="guesser"))
        assert isinstance(decode_server(ws.receive_bytes()), Welcome)


def test_json_text_frame_is_rejected(client):
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "hello"})
        with pytest.raises(WebSocketDisconnect) as e:
            ws.receive_bytes()
        assert e.value.code == 1003


@pytest.fixture
def short_round(monkeypatch):
    monkeypatch.setattr(settings, "MAX_TICKS", 4)
    monkeypatch.setattr(settings, "WATCHDOG_S", 0.3)


def state_frame(tick: int, n: int) -> bytes:
    return encode(make_state(tick, np.zeros((n, 4), np.float32)))


def inputs_frame(start: int, count: int) -> bytes:
    return encode(
        Inputs(
            start_tick=start,
            count=count,
            data=f32_to_bin(np.zeros((count, 2), np.float32)),
        )
    )


def join(ws, hello) -> RoundStart:
    ws.send_bytes(hello())
    assert isinstance(decode_server(ws.receive_bytes()), Welcome)
    start = decode_server(ws.receive_bytes())
    assert isinstance(start, RoundStart)
    return start


def play(ws, start: RoundStart) -> RoundEnd:
    for t in range(3):
        ws.send_bytes(state_frame(t, start.n_sheep))
    ws.send_bytes(inputs_frame(0, start.max_ticks))
    ws.send_bytes(state_frame(3, start.n_sheep))
    end = decode_server(ws.receive_bytes())
    assert isinstance(end, RoundEnd)
    return end


def test_round_times_out(client, hello, short_round):
    with client.websocket_connect("/ws") as ws:
        start = join(ws, hello)
        end = play(ws, start)
        assert (end.reason, end.end_tick, end.round_no) == ("timeout", 4, 0)
        assert end.human_idx == start.human_idx


def test_play_again_starts_next_round(client, hello, short_round):
    with client.websocket_connect("/ws") as ws:
        first = join(ws, hello)
        play(ws, first)
        ws.send_bytes(encode(PlayAgain()))
        second = decode_server(ws.receive_bytes())
        assert isinstance(second, RoundStart)
        assert (second.round_no, second.match_id) == (1, first.match_id)


def test_second_round_is_independent(client, hello, short_round):
    with client.websocket_connect("/ws") as ws:
        first = join(ws, hello)
        play(ws, first)
        ws.send_bytes(encode(PlayAgain()))
        second = decode_server(ws.receive_bytes())
        assert isinstance(second, RoundStart)
        assert second.seed != first.seed  # 1 in 2**32 flake, accepted
        end = play(ws, second)  # ticks restart at 0
        assert (end.reason, end.round_no) == ("timeout", 1)


def test_state_out_of_order_is_fatal(client, hello, assert_fatal, short_round):
    with client.websocket_connect("/ws") as ws:
        start = join(ws, hello)
        ws.send_bytes(state_frame(1, start.n_sheep))
        assert_fatal(ws, "bad_message")


def test_play_again_mid_round_is_a_warning(client, hello, short_round):
    with client.websocket_connect("/ws") as ws:
        start = join(ws, hello)
        ws.send_bytes(encode(PlayAgain()))
        err = decode_server(ws.receive_bytes())
        assert (
            isinstance(err, ServerError) and not err.fatal and err.code == "bad_message"
        )
        assert play(ws, start).reason == "timeout"  # the round carried on


def test_state_between_rounds_is_fatal(client, hello, assert_fatal, short_round):
    with client.websocket_connect("/ws") as ws:
        start = join(ws, hello)
        play(ws, start)
        ws.send_bytes(state_frame(0, start.n_sheep))
        assert_fatal(ws, "bad_message")


def test_silent_client_is_aborted(client, hello, short_round):
    with client.websocket_connect("/ws") as ws:
        start = join(ws, hello)
        ws.send_bytes(state_frame(0, start.n_sheep))
        end = decode_server(ws.receive_bytes())  # blocks until the watchdog fires
        assert isinstance(end, RoundEnd)
        assert (end.reason, end.end_tick) == ("abort", 1)


@pytest.fixture
def ai_finds_fast(monkeypatch):
    # 2 sheep, one pick per tick: the pick at tick 2 always hits.
    monkeypatch.setattr(settings, "N_SHEEP", 2)
    monkeypatch.setattr(settings, "AI_GUESS_TICKS", 1)


def test_ai_guess_ends_round_and_stray_frames_are_dropped(
    client, hello, short_round, ai_finds_fast
):
    with client.websocket_connect("/ws") as ws:
        start = join(ws, hello)
        for t in range(3):
            ws.send_bytes(state_frame(t, start.n_sheep))

        msgs = []
        while not msgs or not isinstance(msgs[-1], RoundEnd):
            msgs.append(decode_server(ws.receive_bytes()))
        end = msgs[-1]
        assert all(isinstance(m, AiGuess) for m in msgs[:-1])
        assert msgs[-2].final and not any(m.final for m in msgs[:-2])
        assert (end.reason, end.ai_guess, end.human_idx) == (
            "guess",
            start.human_idx,
            start.human_idx,
        )

        # frames the client sent before it saw round_end
        ws.send_bytes(state_frame(3, start.n_sheep))
        ws.send_bytes(inputs_frame(0, 4))
        ws.send_bytes(encode(PlayAgain()))
        assert isinstance(decode_server(ws.receive_bytes()), RoundStart)
