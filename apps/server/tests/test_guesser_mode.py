import pytest
from sheep_protocol import PlayAgain, RoundStart, Welcome, decode_server, encode

from sheep_server.game.match import Match
from test_ws import play, short_round  # noqa: F401


def test_default_is_random():
    assert Match().next_round().guesser_mode == "random"


@pytest.mark.parametrize("mode", ["pretrained", "dynamic", "human"])
def test_unavailable_mode_plays_random_and_says_so(mode, monkeypatch):
    from sheep_server.game import guesser

    monkeypatch.setattr(guesser, "GUESSERS", {"random": guesser.RandomGuesser})
    m = Match()
    m.request_guesser(mode)
    assert m.next_round().guesser_mode == "random"


def test_none_keeps_the_guesser():
    m = Match()
    before = m.guesser
    m.request_guesser(None)
    assert m.guesser is before


def test_choice_is_used_once_the_guesser_exists(
    client, hello, short_round, monkeypatch
):  # noqa: F811
    from sheep_server.game import guesser

    class Fake(guesser.RandomGuesser):
        pass

    monkeypatch.setitem(guesser.GUESSERS, "pretrained", Fake)
    with client.websocket_connect("/ws") as ws:
        ws.send_bytes(hello(guesser_mode="pretrained"))
        assert isinstance(decode_server(ws.receive_bytes()), Welcome)
        modes = []
        for again in (PlayAgain(), PlayAgain(guesser_mode="random"), None):
            start = decode_server(ws.receive_bytes())
            assert isinstance(start, RoundStart)
            modes.append(start.guesser_mode)
            play(ws, start)
            if again:
                ws.send_bytes(encode(again))
    assert modes == ["pretrained", "pretrained", "random"]
