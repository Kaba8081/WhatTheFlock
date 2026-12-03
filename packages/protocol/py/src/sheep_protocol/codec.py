"""msgpack codec for the sheep protocol (server, trainer, tooling).

One WebSocket binary frame == one msgpack map == one message.
Float arrays travel as msgpack ``bin`` of packed little-endian float32 (f32le).
Decoding validates with the generated Pydantic models in *strict* mode
(no silent str->bytes or "1"->1 coercion) and checks bin lengths.
"""

from __future__ import annotations

from typing import Mapping, cast

import msgpack
import numpy as np
from pydantic import BaseModel, ValidationError

from .generated.constants import INPUT_STRIDE, STATE_STRIDE
from .generated.messages import (
    AiGuess,
    Guess,
    Hello,
    Inputs,
    ModelUpdate,
    PlayAgain,
    RoundEnd,
    RoundStart,
    RoundUpload,
    ServerError,
    State,
    Welcome,
)

F32LE = np.dtype("<f4")

ClientMessage = Hello | State | Inputs | Guess | PlayAgain
ServerMessage = Welcome | ServerError | RoundStart | State | AiGuess | RoundEnd | ModelUpdate
AnyMessage = ClientMessage | ServerMessage | RoundUpload

CLIENT_TYPES: Mapping[str, type[BaseModel]] = {
    "hello": Hello, "state": State, "inputs": Inputs, "guess": Guess, "play_again": PlayAgain,
}
SERVER_TYPES: Mapping[str, type[BaseModel]] = {
    "welcome": Welcome, "error": ServerError, "round_start": RoundStart,
    "state": State, "ai_guess": AiGuess, "round_end": RoundEnd, "model_update": ModelUpdate,
}
ALL_TYPES: Mapping[str, type[BaseModel]] = {**CLIENT_TYPES, **SERVER_TYPES, "round_upload": RoundUpload}


class ProtocolError(ValueError):
    pass


# ---------- float32 <-> bin ----------

def f32_to_bin(arr: np.ndarray) -> bytes:
    """Any float array -> packed little-endian float32 bytes (C order)."""
    return np.ascontiguousarray(arr, dtype=F32LE).tobytes()


def bin_to_f32(b: bytes, shape: tuple[int, ...] | None = None) -> np.ndarray:
    """bin -> read-only float32 array (zero-copy view of the bytes)."""
    if len(b) % 4:
        raise ProtocolError(f"bin length {len(b)} is not a multiple of 4")
    a = np.frombuffer(b, dtype=F32LE)
    return a.reshape(shape) if shape is not None else a


# ---------- encode / decode ----------

def encode(msg: BaseModel) -> bytes:
    _check_layout(msg)
    return cast(bytes, msgpack.packb(msg.model_dump(), use_bin_type=True))


def _decode(buf: bytes, allowed: Mapping[str, type[BaseModel]]) -> BaseModel:
    try:
        raw = msgpack.unpackb(buf, raw=False, strict_map_key=True)
    except Exception as e:  # msgpack raises several exception types
        raise ProtocolError(f"invalid msgpack: {e}") from e
    if not isinstance(raw, dict):
        raise ProtocolError("message is not a msgpack map")
    cls = allowed.get(raw.get("type"))  # type: ignore[arg-type]
    if cls is None:
        raise ProtocolError(f"unexpected message type: {raw.get('type')!r}")
    try:
        msg = cls.model_validate(raw, strict=True)
    except ValidationError as e:
        raise ProtocolError(str(e)) from e
    _check_layout(msg)
    return msg


def decode_client(buf: bytes) -> ClientMessage:
    """Server side: frames received from browsers."""
    return _decode(buf, CLIENT_TYPES)  # type: ignore[return-value]


def decode_server(buf: bytes) -> ServerMessage:
    """Tests/bots: frames received from the server."""
    return _decode(buf, SERVER_TYPES)  # type: ignore[return-value]


def decode_any(buf: bytes) -> AnyMessage:
    """Any message incl. RoundUpload files."""
    return _decode(buf, ALL_TYPES)  # type: ignore[return-value]


# ---------- layout checks ----------

def _expect_bin(name: str, b: bytes, floats: int) -> None:
    if len(b) != floats * 4:
        raise ProtocolError(f"{name}: expected {floats} f32 ({floats * 4} B), got {len(b)} B")


def _check_layout(msg: BaseModel) -> None:
    match msg:
        case State():
            _expect_bin("state.data", msg.data, msg.n_sheep * STATE_STRIDE)
        case Inputs():
            _expect_bin("inputs.data", msg.data, msg.count * INPUT_STRIDE)
        case AiGuess():
            _expect_bin("ai_guess.probs", msg.probs, msg.n_sheep)
        case ModelUpdate():
            _expect_bin("model_update.weight_delta", msg.weight_delta, msg.hidden * msg.hidden)
            _expect_bin("model_update.base_curve", msg.base_curve, msg.n_points)
            _expect_bin("model_update.adapted_curve", msg.adapted_curve, msg.n_points)
        case RoundUpload():
            _expect_bin("round_upload.states", msg.states, msg.n_ticks * msg.n_sheep * STATE_STRIDE)
            _expect_bin("round_upload.inputs", msg.inputs, msg.n_ticks * INPUT_STRIDE)


# ---------- convenience builders / views ----------

def make_state(tick: int, sheep: np.ndarray) -> State:
    """sheep: [n_sheep, 4] = x, y, vx, vy"""
    return State(tick=tick, n_sheep=sheep.shape[0], data=f32_to_bin(sheep))


def make_ai_guess(tick: int, probs: np.ndarray, final: bool = False, pick: int | None = None) -> AiGuess:
    return AiGuess(tick=tick, n_sheep=probs.shape[0], probs=f32_to_bin(probs), final=final, pick=pick)


def state_array(m: State) -> np.ndarray:
    return bin_to_f32(m.data, (m.n_sheep, STATE_STRIDE))


def inputs_array(m: Inputs) -> np.ndarray:
    return bin_to_f32(m.data, (m.count, INPUT_STRIDE))


def ai_probs(m: AiGuess) -> np.ndarray:
    return bin_to_f32(m.probs)


def upload_states(m: RoundUpload) -> np.ndarray:
    return bin_to_f32(m.states, (m.n_ticks, m.n_sheep, STATE_STRIDE))


def upload_inputs(m: RoundUpload) -> np.ndarray:
    return bin_to_f32(m.inputs, (m.n_ticks, INPUT_STRIDE))
