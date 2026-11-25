"""AI guessers. `start_round` is where per-round state resets."""

import logging
import random
from collections.abc import Callable
from typing import Protocol

import numpy as np
from sheep_protocol import ModelUpdate

from .models import FinishedRound, GuesserMode

logger = logging.getLogger(__name__)


class Guesser(Protocol):
    def start_round(self, n_sheep: int) -> None: ...

    def belief(self, states: np.ndarray) -> np.ndarray:
        """How likely each sheep is the human, from the states seen so far."""
        ...

    def pick(self, states: np.ndarray) -> tuple[int, np.ndarray]:
        """The sheep to try and the probabilities to show, from the states seen so far."""
        ...

    def end_round(self, finished: FinishedRound) -> ModelUpdate | None:
        """Learn from a finished round. Only the dynamic guesser returns what it changed."""
        ...


class RandomGuesser:
    """Picks a sheep it has not tried yet. Lives for a whole match."""

    def __init__(self, rng: random.Random | None = None) -> None:
        self.rng = rng or random.Random()
        self.untried: list[int] = []
        self.n_sheep = 0

    def start_round(self, n_sheep: int) -> None:
        self.untried = list(range(n_sheep))
        self.n_sheep = n_sheep

    def belief(self, states: np.ndarray) -> np.ndarray:
        probs = np.zeros(self.n_sheep, np.float32)
        probs[self.untried] = 1 / len(self.untried)
        return probs

    def pick(self, states: np.ndarray) -> tuple[int, np.ndarray]:
        idx = self.untried.pop(self.rng.randrange(len(self.untried)))
        probs = np.zeros(self.n_sheep, np.float32)
        probs[idx] = 1.0
        return idx, probs

    def end_round(self, finished: FinishedRound) -> ModelUpdate | None:
        return None


def model_guessers() -> dict[GuesserMode, Callable[[], Guesser]]:
    """The pretrained and dynamic guessers, or none if torch or the model is missing."""
    try:
        from .model_guessers import DynamicGuesser, PretrainedGuesser, load_base_model
    except ImportError:
        logger.warning("torch is not installed, only the random guesser is available")
        return {}
    model = load_base_model()
    if model is None:
        return {}
    return {"pretrained": lambda: PretrainedGuesser(model), "dynamic": lambda: DynamicGuesser(model)}


GUESSERS: dict[GuesserMode, Callable[[], Guesser]] = {"random": RandomGuesser, **model_guessers()}


def make_guesser(requested: GuesserMode) -> tuple[GuesserMode, Guesser]:
    """The guesser for `requested`, and the mode really used: "random" if it is not available."""
    mode: GuesserMode = requested if requested in GUESSERS else "random"
    if mode != requested:
        logger.warning("guesser %r is not available, using %r", requested, mode)
    return mode, GUESSERS[mode]()
