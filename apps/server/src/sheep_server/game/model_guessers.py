"""Guessers backed by the trained model. Importing this needs torch."""

import logging

import numpy as np
import torch
from sheep_ml.adapt import MatchAdapter
from sheep_ml.features import features
from sheep_ml.game import pick
from sheep_ml.model import Guesser as Model
from sheep_ml.model import load, scores
from sheep_protocol import SIM_VERSION

from sheep_server import settings
from .models import FinishedRound

logger = logging.getLogger(__name__)


def load_base_model() -> Model | None:
    if not (settings.MODEL_DIR / "meta.json").exists():
        logger.warning("no model in %s, train one with trainer:train", settings.MODEL_DIR)
        return None
    model, meta = load(settings.MODEL_DIR)
    if meta["sim_version"] != SIM_VERSION:
        logger.warning("model in %s was trained on sim %s, server runs sim %s", settings.MODEL_DIR, meta["sim_version"], SIM_VERSION)
        return None
    logger.info("loaded model from %s", settings.MODEL_DIR)
    return model


class PretrainedGuesser:
    """Scores every sheep with the model and tries the most likely one it has not tried yet."""

    def __init__(self, model: Model) -> None:
        self.model = model
        self.head = model.head
        self.start_round(0)

    def start_round(self, n_sheep: int) -> None:
        self.tried: set[int] = set()
        self.hidden: torch.Tensor | None = None
        self.seen = 0

    def pick(self, states: np.ndarray) -> tuple[int, np.ndarray]:
        # only the new ticks go through the gru, plus one earlier tick that the features compare against
        start = max(self.seen - 1, 0)
        with torch.no_grad():
            f = features(torch.from_numpy(states[start:]).unsqueeze(0))
            if self.seen > 0:
                f = f[:, 1:]
            emb, self.hidden = self.model.encode(f, self.hidden)
            logits = scores(self.head, emb[0, -1])
        self.seen = len(states)

        masked = logits.clone()
        masked[list(self.tried)] = float("-inf")
        probs = torch.softmax(masked, 0).numpy()
        idx = pick(logits, self.tried)
        self.tried.add(idx)
        return idx, probs

    def end_round(self, finished: FinishedRound) -> None:
        pass


class DynamicGuesser(PretrainedGuesser):
    """A pretrained guesser whose head adapts to this player after every round of the match."""

    def __init__(self, model: Model) -> None:
        super().__init__(model)
        self.adapter = MatchAdapter(model.head)

    def end_round(self, finished: FinishedRound) -> None:
        with torch.no_grad():
            emb, _ = self.model.encode(features(torch.from_numpy(finished.states.copy()).unsqueeze(0)))
        log = self.adapter.end_round(emb[0], finished.rnd.human_idx)
        self.head = self.adapter.head
        logger.info("dynamic match %s round %d %s", finished.rnd.match_id, finished.rnd.round_no, log)
