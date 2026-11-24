"""Match lifecycle: rolls `seed` and `human_idx` server-side, never by the client."""

import secrets
from dataclasses import dataclass, field
from uuid import uuid4

from sheep_server import settings
from .models import Round


@dataclass
class Match:
    match_id: str = field(default_factory=lambda: uuid4().hex)
    rounds: list[Round] = field(default_factory=list)

    def next_round(self) -> Round:
        rnd = Round(
            match_id=self.match_id,
            round_no=len(self.rounds),
            seed=secrets.randbelow(2**32),
            n_sheep=settings.N_SHEEP,
            max_ticks=settings.MAX_TICKS,
            guesser_mode=settings.GUESSER_MODE,
            human_idx=secrets.randbelow(settings.N_SHEEP),
        )
        self.rounds.append(rnd)
        return rnd
