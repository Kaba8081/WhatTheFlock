import pytest
from fastapi import WebSocketDisconnect
from fastapi.testclient import TestClient
from sheep_protocol import PROTOCOL_VERSION, SIM_VERSION, Hello, ServerError, decode_server, encode

from sheep_server.main import app


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture
def hello():
    def make(**over) -> bytes:
        fields = dict(protocol_version=PROTOCOL_VERSION, sim_version=SIM_VERSION, role="sheep", room="r1", client_id="c1")
        return encode(Hello(**{**fields, **over}))

    return make


@pytest.fixture
def assert_fatal():
    def check(ws, code: str) -> None:
        err = decode_server(ws.receive_bytes())
        assert isinstance(err, ServerError) and err.fatal and err.code == code
        with pytest.raises(WebSocketDisconnect) as e:
            ws.receive_bytes()
        assert e.value.code == 1008

    return check
