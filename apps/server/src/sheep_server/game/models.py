"""Server-side domain models. Wire messages live in `sheep_protocol`."""

from dataclasses import dataclass, field
from typing import Literal
from uuid import uuid4

import numpy as np
from sheep_protocol import TICK_HZ, RoundEnd, RoundStart, Welcome

from sheep_server import settings

Role = Literal["sheep", "guesser"]
GuesserMode = Literal["human", "random", "pretrained", "dynamic"]


@dataclass(frozen=True)
class Player:
    role: Role
    room: str
    client_id: str
    player_id: str = field(default_factory=lambda: uuid4().hex)

    def welcome(self) -> Welcome:
        return Welcome(player_id=self.player_id, role=self.role, room=self.room)


@dataclass(frozen=True)
class Round:
    """One round. `human_idx` is the label: only the sheep player may see it before round end."""

    match_id: str
    round_no: int
    seed: int
    n_sheep: int
    max_ticks: int
    guesser_mode: GuesserMode
    human_idx: int

    def start_for(self, role: Role) -> RoundStart:
        return RoundStart(
            match_id=self.match_id,
            round_no=self.round_no,
            seed=self.seed,
            n_sheep=self.n_sheep,
            tick_hz=TICK_HZ,
            max_ticks=self.max_ticks,
            guesser_mode=self.guesser_mode,
            human_idx=self.human_idx if role == "sheep" else None,
            ai_guess_ticks=settings.guess_ticks(self.max_ticks),
        )


@dataclass(frozen=True)
class FinishedRound:
    """What dynamic mode learns from: the flock's states and the label (`rnd.human_idx`)."""

    rnd: Round
    states: np.ndarray  # [end_tick, n_sheep, 4]
    end: RoundEnd
