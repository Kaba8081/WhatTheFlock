from fastapi.testclient import TestClient

from api.main import app

client = TestClient(app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_ws_ping_pong():
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "ping", "tick": 1})
        assert ws.receive_json() == {"type": "pong", "tick": 1}


def test_ws_unknown_type():
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "nope"})
        assert ws.receive_json()["type"] == "error"