"""Guessers backed by the trained model. Importing this needs torch."""

import logging

import numpy as np
import torch
from sheep_ml.adapt import TICK_STRIDE, MatchAdapter
from sheep_ml.features import features
from sheep_ml.game import pick
from sheep_ml.model import Guesser as Model
from sheep_ml.model import load, scores
from sheep_protocol import SIM_VERSION, ModelUpdate, f32_to_bin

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
        self.last = torch.zeros(n_sheep)

    def _update(self, states: np.ndarray) -> torch.Tensor:
        """Logits for the newest tick. Only ticks not seen yet go through the gru."""
        if len(states) == self.seen:
            return self.last
        # one earlier tick goes in too, the features compare every tick against the one before it
        start = max(self.seen - 1, 0)
        with torch.no_grad():
            f = features(torch.from_numpy(states[start:]).unsqueeze(0))
            if self.seen > 0:
                f = f[:, 1:]
            emb, self.hidden = self.model.encode(f, self.hidden)
            self.last = scores(self.head, emb[0, -1])
        self.seen = len(states)
        return self.last

    def belief(self, states: np.ndarray) -> np.ndarray:
        masked = self._update(states).clone()
        masked[list(self.tried)] = float("-inf")
        return torch.softmax(masked, 0).numpy()

    def pick(self, states: np.ndarray) -> tuple[int, np.ndarray]:
        probs = self.belief(states)
        idx = pick(self.last, self.tried)
        self.tried.add(idx)
        return idx, probs

    def end_round(self, finished: FinishedRound) -> ModelUpdate | None:
        return None


class DynamicGuesser(PretrainedGuesser):
    """A pretrained guesser whose head adapts to this player after every round of the match."""

    def __init__(self, model: Model) -> None:
        super().__init__(model)
        self.adapter = MatchAdapter(model.head)

    def end_round(self, finished: FinishedRound) -> ModelUpdate:
        label = finished.rnd.human_idx
        with torch.no_grad():
            emb, _ = self.model.encode(features(torch.from_numpy(finished.states.copy()).unsqueeze(0)))
        log = self.adapter.end_round(emb[0], label)
        self.head = self.adapter.head
        logger.info("dynamic match %s round %d %s", finished.rnd.match_id, finished.rnd.round_no, log)

        base, trained = self.adapter.base_head, self.adapter.trained
        points = emb[0, ::TICK_STRIDE]
        with torch.no_grad():
            base_curve = torch.softmax(scores(base, points), -1)[:, label]
            adapted_curve = torch.softmax(scores(trained, points), -1)[:, label]
            delta = trained[0].weight - base[0].weight
        return ModelUpdate(
            round_no=finished.rnd.round_no,
            hidden=delta.shape[0],
            n_points=len(points),
            weight_delta=f32_to_bin(delta.numpy()),
            base_curve=f32_to_bin(base_curve.numpy()),
            adapted_curve=f32_to_bin(adapted_curve.numpy()),
            base_loss=log["base_loss"],
            adapter_loss=log["adapter_loss"],
            gain=log["gain"],
            next=log["next"],
        )
