import pytest
from sheep_protocol import PROTOCOL_VERSION, SIM_VERSION, Guess, encode


@pytest.mark.parametrize(
    "over, code",
    [
        ({"protocol_version": PROTOCOL_VERSION + 1}, "protocol_mismatch"),
        ({"sim_version": SIM_VERSION + 1}, "sim_mismatch"),
    ],
)
def test_version_mismatch_is_fatal(client, hello, assert_fatal, over, code):
    with client.websocket_connect("/ws") as ws:
        ws.send_bytes(hello(**over))
        assert_fatal(ws, code)


def test_first_frame_must_be_hello(client, assert_fatal):
    with client.websocket_connect("/ws") as ws:
        ws.send_bytes(encode(Guess(tick=0, sheep_idx=0)))
        assert_fatal(ws, "bad_message")


def test_garbage_first_frame(client, assert_fatal):
    with client.websocket_connect("/ws") as ws:
        ws.send_bytes(b"\xc1")  # 0xc1 is never valid msgpack
        assert_fatal(ws, "bad_message")
