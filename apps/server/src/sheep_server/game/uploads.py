"""Uploaded rounds: check them against what this server played, then store them."""

import os
from collections import OrderedDict
from dataclasses import dataclass, field
from pathlib import Path
from uuid import uuid4

import numpy as np
from sheep_protocol import (
    PROTOCOL_VERSION,
    SIM_VERSION,
    TICK_HZ,
    RoundEnd,
    RoundUpload,
    upload_inputs,
    upload_states,
)

from .models import Round

RoundKey = tuple[str, int]  # match_id, round_no


class UploadInvalid(ValueError):
    """The upload does not describe the round this server played."""


class UploadConflict(ValueError):
    """The round is unknown here, or another upload of it is already stored."""


@dataclass
class PlayedRounds:
    """Label and length of recent rounds, without their states. The oldest are dropped first."""

    limit: int = 10_000
    rounds: OrderedDict[RoundKey, tuple[Round, RoundEnd]] = field(
        default_factory=OrderedDict
    )

    def add(self, rnd: Round, end: RoundEnd) -> None:
        if end.reason == "abort":  # not a finished episode
            return
        self.rounds[(rnd.match_id, rnd.round_no)] = (rnd, end)
        while len(self.rounds) > self.limit:
            self.rounds.popitem(last=False)

    def check(self, up: RoundUpload) -> None:
        played = self.rounds.get((up.match_id, up.round_no))
        if played is None:
            raise UploadConflict("this server has no such finished round")
        rnd, end = played
        expected = {
            "protocol_version": PROTOCOL_VERSION,
            "sim_version": SIM_VERSION,
            "source": "live",
            "tick_hz": TICK_HZ,
            "seed": rnd.seed,
            "n_sheep": rnd.n_sheep,
            "human_idx": rnd.human_idx,
            "guesser_mode": rnd.guesser_mode,
            "n_ticks": end.end_tick,
        }
        for name, want in expected.items():
            if getattr(up, name) != want:
                raise UploadInvalid(f"{name} does not match the round")
        if not np.isfinite(upload_states(up)).all():
            raise UploadInvalid("states are not finite")
        if not np.isfinite(upload_inputs(up)).all():
            raise UploadInvalid("inputs are not finite")


def store(up: RoundUpload, raw: bytes, folder: Path) -> bool:
    """
    Write `raw` as `<match_id>-r<round_no>.msgpack`. False if the same bytes are already there.
    Call only after `PlayedRounds.check`: it proves that `match_id` is one of ours, so a safe file name.
    """
    path = folder / f"{up.match_id}-r{up.round_no}.msgpack"
    folder.mkdir(parents=True, exist_ok=True)
    if path.exists():
        if path.read_bytes() == raw:
            return False
        raise UploadConflict("a different upload of this round is already stored")
    # Never leave a half-written file for datagen to read.
    tmp = folder / f".{uuid4().hex}.tmp"
    try:
        tmp.write_bytes(raw)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)
    return True


played_rounds = PlayedRounds()
