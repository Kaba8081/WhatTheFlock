import numpy as np
import pytest

from sheep_protocol import (
    ProtocolError,
    State,
    decode_any,
    decode_client,
    encode,
    make_state,
    state_array,
    upload_states,
)

from .samples import FIXTURES, load_samples

SAMPLES = load_samples()


@pytest.mark.parametrize("name", SAMPLES)
def test_roundtrip(name):
    msg = SAMPLES[name]
    assert decode_any(encode(msg)) == msg


@pytest.mark.parametrize("name", SAMPLES)
def test_decodes_ts_fixture(name):
    f = FIXTURES / "ts" / f"{name}.msgpack"
    if not f.exists():
        pytest.skip("run `bun run fixtures:ts` first")
    assert decode_any(f.read_bytes()) == SAMPLES[name]


def test_state_layout():
    sheep = np.arange(12, dtype=np.float32).reshape(3, 4)
    back = decode_client(encode(make_state(5, sheep)))
    assert isinstance(back, State)
    np.testing.assert_array_equal(state_array(back), sheep)


def test_upload_layout():
    up = SAMPLES["round_upload"]
    s = upload_states(up)
    assert s.shape == (2, 2, 4)
    assert s[1, 1, 1] == np.float32(5.05)  # tick 1, sheep 1, y


def test_rejects_wrong_bin_length():
    bad = SAMPLES["state"].model_copy(update={"n_sheep": 4})
    with pytest.raises(ProtocolError):
        encode(bad)


def test_rejects_server_type_from_client():
    with pytest.raises(ProtocolError):
        decode_client(encode(SAMPLES["welcome"]))


def test_strict_no_coercion():
    import msgpack

    frame = msgpack.packb({"type": "guess", "tick": "5", "sheep_idx": 1})
    with pytest.raises(ProtocolError):
        decode_client(frame)
