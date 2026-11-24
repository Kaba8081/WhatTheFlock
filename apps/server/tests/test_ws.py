import pytest
from fastapi import WebSocketDisconnect
from sheep_protocol import TICK_HZ, RoundStart, Welcome, decode_server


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
