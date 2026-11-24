"""Match lifecycle: rolls `seed` and `human_idx` server-side, never by the client."""

import secrets
from dataclasses import dataclass, field
from typing import Literal
from uuid import uuid4

from sheep_protocol import RoundEnd

from sheep_server import settings
from .guesser import RandomGuesser
from .models import FinishedRound, Round
from .round_run import RoundRun


@dataclass
class Score:
    ai: int = 0  # rounds the AI found the human
    sheep: int = 0  # rounds that timed out


@dataclass
class Match:
    match_id: str = field(default_factory=lambda: uuid4().hex)
    rounds: list[Round] = field(default_factory=list)
    mode: Literal["human", "pretrained", "dynamic"] = field(
        default_factory=lambda: settings.GUESSER_MODE
    )
    guesser: RandomGuesser = field(default_factory=RandomGuesser)
    finished: list[FinishedRound] = field(default_factory=list)
    score: Score = field(default_factory=Score)

    def next_round(self) -> Round:
        rnd = Round(
            match_id=self.match_id,
            round_no=len(self.rounds),
            seed=secrets.randbelow(2**32),
            n_sheep=settings.N_SHEEP,
            max_ticks=settings.MAX_TICKS,
            guesser_mode=self.mode,
            human_idx=secrets.randbelow(settings.N_SHEEP),
        )
        self.rounds.append(rnd)
        return rnd

    def finish_round(self, run: RoundRun, end: RoundEnd) -> None:
        """Keep the round for later learning and update the score."""
        self.finished.append(FinishedRound(run.rnd, run.states[: end.end_tick], end))
        if end.reason == "guess":
            self.score.ai += 1
        elif end.reason == "timeout":
            self.score.sheep += 1
