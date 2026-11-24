"""AI guessers. `start_round` is where per-round state resets."""

import logging
import random

from .models import GuesserMode

logger = logging.getLogger(__name__)


class RandomGuesser:
    """Picks a sheep it has not tried yet. Lives for a whole match."""

    def __init__(self, rng: random.Random | None = None) -> None:
        self.rng = rng or random.Random()
        self.untried: list[int] = []

    def start_round(self, n_sheep: int) -> None:
        self.untried = list(range(n_sheep))

    def pick(self) -> int:
        return self.untried.pop(self.rng.randrange(len(self.untried)))


# Modes this server can play. "pretrained" and "dynamic" join here once they exist.
GUESSERS: dict[GuesserMode, type[RandomGuesser]] = {"random": RandomGuesser}


def make_guesser(requested: GuesserMode) -> tuple[GuesserMode, RandomGuesser]:
    """The guesser for `requested`, and the mode really used: "random" if it is not available."""
    mode: GuesserMode = requested if requested in GUESSERS else "random"
    if mode != requested:
        logger.warning("guesser %r is not available, using %r", requested, mode)
    return mode, GUESSERS[mode]()
