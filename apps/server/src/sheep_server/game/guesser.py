"""AI guessers. `start_round` is where per-round state resets."""

import random


class RandomGuesser:
    """Picks a sheep it has not tried yet. Lives for a whole match."""

    def __init__(self, rng: random.Random | None = None) -> None:
        self.rng = rng or random.Random()
        self.untried: list[int] = []

    def start_round(self, n_sheep: int) -> None:
        self.untried = list(range(n_sheep))

    def pick(self) -> int:
        return self.untried.pop(self.rng.randrange(len(self.untried)))
