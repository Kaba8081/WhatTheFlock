import numpy as np
import pytest
from sheep_protocol import (
    PROTOCOL_VERSION,
    SIM_VERSION,
    TICK_HZ,
    RoundUpload,
    decode_any,
    encode,
    f32_to_bin,
)

from sheep_server import settings
from sheep_server.game.uploads import PlayedRounds, played_rounds
from test_ws import ai_finds_fast, join, play, short_round, state_frame  # noqa: F401

HEADERS = {"content-type": "application/msgpack"}


@pytest.fixture(autouse=True)
def upload_dir(monkeypatch, tmp_path):
    folder = tmp_path / "uploads" / "live"
    monkeypatch.setattr(settings, "UPLOAD_DIR", folder)
    yield folder
    played_rounds.rounds.clear()


@pytest.fixture
def played(client, hello, short_round):  # noqa: F811
    with client.websocket_connect("/ws") as ws:
        start = join(ws, hello)
        return start, play(ws, start)


def upload(start, end, **over) -> RoundUpload:
    n, ticks = over.get("n_sheep", start.n_sheep), over.get("n_ticks", end.end_tick)
    fields = dict(
        protocol_version=PROTOCOL_VERSION,
        sim_version=SIM_VERSION,
        source="live",
        bot=None,
        guesser_mode=start.guesser_mode,
        match_id=start.match_id,
        round_no=start.round_no,
        seed=start.seed,
        n_sheep=n,
        n_ticks=ticks,
        tick_hz=TICK_HZ,
        human_idx=start.human_idx,
        states=f32_to_bin(np.zeros((ticks, n, 4), np.float32)),
        inputs=f32_to_bin(np.zeros((ticks, 2), np.float32)),
        guesses=[],
    )
    return RoundUpload(**{**fields, **over})


def post(client, msg, headers=HEADERS):
    body = msg if isinstance(msg, bytes) else encode(msg)
    return client.post("/rounds", content=body, headers=headers)


def files(folder):
    return [p.name for p in folder.iterdir()] if folder.exists() else []


def test_stores_the_bytes_under_the_round_name(client, played, upload_dir):
    start, end = played
    msg = upload(start, end)
    assert post(client, msg).status_code == 201
    name = f"{start.match_id}-r0.msgpack"
    assert files(upload_dir) == [name]
    raw = (upload_dir / name).read_bytes()
    assert raw == encode(msg)
    assert decode_any(raw) == msg


def test_retry_does_not_duplicate(client, played, upload_dir):
    msg = upload(*played)
    assert [post(client, msg).status_code for _ in range(2)] == [201, 200]
    assert len(files(upload_dir)) == 1


def test_a_different_upload_never_overwrites(client, played, upload_dir):
    first = upload(*played)
    post(client, first)
    assert post(client, upload(*played, bot="web-bot")).status_code == 409
    [name] = files(upload_dir)
    assert (upload_dir / name).read_bytes() == encode(first)


@pytest.mark.parametrize(
    "over",
    [
        {"protocol_version": PROTOCOL_VERSION + 1},
        {"sim_version": SIM_VERSION + 1},
        {"source": "datagen"},
        {"guesser_mode": "human"},
        {"tick_hz": TICK_HZ + 1},
        {"n_sheep": 2},
        {"n_ticks": 3},
        {"states": f32_to_bin(np.full((4, settings.N_SHEEP, 4), np.nan, np.float32))},
        {"inputs": f32_to_bin(np.full((4, 2), np.inf, np.float32))},
    ],
)
def test_rejects_what_does_not_match_the_round(client, played, upload_dir, over):
    assert post(client, upload(*played, **over)).status_code == 422
    assert files(upload_dir) == []


def test_rejects_wrong_seed_or_label(client, played, upload_dir):
    start, end = played
    wrong_seed = (start.seed + 1) % 2**32
    wrong_idx = (start.human_idx + 1) % start.n_sheep
    for over in ({"seed": wrong_seed}, {"human_idx": wrong_idx}):
        assert post(client, upload(start, end, **over)).status_code == 422
    assert files(upload_dir) == []


@pytest.mark.parametrize("over", [{"match_id": "../../evil"}, {"round_no": 9}])
def test_unknown_round(client, played, upload_dir, over):
    assert post(client, upload(*played, **over)).status_code == 409
    assert files(upload_dir) == []


def test_rejects_bad_bodies(client, played, upload_dir):
    msg = upload(*played)
    assert post(client, b"junk").status_code == 400
    assert post(client, state_frame(0, 2)).status_code == 400
    assert post(client, msg, {"content-type": "text/plain"}).status_code == 415
    assert post(client, b"0" * 1_000_000).status_code == 413
    assert files(upload_dir) == []


def test_round_ended_by_a_guess_can_be_uploaded(
    client, hello, short_round, ai_finds_fast
):  # noqa: F811
    from sheep_protocol import RoundEnd, decode_server

    with client.websocket_connect("/ws") as ws:
        start = join(ws, hello)
        for t in range(3):
            ws.send_bytes(state_frame(t, start.n_sheep))
        end = None
        while not isinstance(end, RoundEnd):
            end = decode_server(ws.receive_bytes())
    assert end.reason == "guess"
    assert post(client, upload(start, end)).status_code == 201


def test_aborted_round_is_unknown(client, hello, short_round):  # noqa: F811
    from sheep_protocol import decode_server

    with client.websocket_connect("/ws") as ws:
        start = join(ws, hello)
        ws.send_bytes(state_frame(0, start.n_sheep))
        end = decode_server(ws.receive_bytes())
    assert end.reason == "abort"
    assert post(client, upload(start, end)).status_code == 409


def test_oldest_rounds_are_dropped(played):
    from dataclasses import replace

    from sheep_server.game.match import Match

    _, end = played
    rounds = PlayedRounds(limit=2)
    first = Match().next_round()
    for i in range(3):
        rounds.add(replace(first, round_no=i), end)
    assert [k[1] for k in rounds.rounds] == [1, 2]
