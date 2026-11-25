"""Match lifecycle: rolls `seed` and `human_idx` server-side, never by the client."""

import secrets
from dataclasses import dataclass, field
from uuid import uuid4

from sheep_protocol import ModelUpdate, RoundEnd

from sheep_server import settings
from .guesser import Guesser, make_guesser
from .models import FinishedRound, GuesserMode, Round
from .round_run import RoundRun


@dataclass
class Score:
    ai: int = 0  # rounds the AI found the human
    sheep: int = 0  # rounds that timed out


@dataclass
class Match:
    match_id: str = field(default_factory=lambda: uuid4().hex)
    rounds: list[Round] = field(default_factory=list)
    # What the next round plays. `mode` is always the mode of `guesser`.
    mode: GuesserMode = field(init=False)
    guesser: Guesser = field(init=False)
    requested: GuesserMode = field(default_factory=lambda: settings.GUESSER_MODE)
    finished: list[FinishedRound] = field(default_factory=list)
    score: Score = field(default_factory=Score)

    def __post_init__(self) -> None:
        self.mode, self.guesser = make_guesser(self.requested)

    def request_guesser(self, mode: GuesserMode | None) -> None:
        """The player's choice for the rounds to come. None keeps the current one."""
        if mode is None or mode == self.requested:
            return
        self.requested = mode
        self.mode, self.guesser = make_guesser(mode)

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

    def finish_round(self, run: RoundRun, end: RoundEnd) -> ModelUpdate | None:
        """Keep the round, let the guesser learn from it and update the score. Returns what the guesser changed."""
        finished = FinishedRound(run.rnd, run.states[: end.end_tick], end)
        self.finished.append(finished)
        update = None if end.reason == "abort" else self.guesser.end_round(finished)
        if end.reason == "guess":
            self.score.ai += 1
        elif end.reason == "timeout":
            self.score.sheep += 1
        return update
