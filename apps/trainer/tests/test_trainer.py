import random

import numpy as np
import torch
from sheep_ml.data import Episode
from sheep_ml.model import Guesser

from sheep_trainer.evaluate import accuracy_at, curve
from sheep_trainer.heuristics import heuristic_correct
from sheep_trainer.train import epoch_order, split_matches, train


def episode(match_id: str, source: str = "wander", ticks: int = 30, seed: int = 0) -> Episode:
    states = np.random.default_rng(seed).uniform(0, 500, (ticks, 5, 4)).astype(np.float32)
    return Episode(states, seed % 5, source, match_id, 0)


def test_split_keeps_matches_whole_and_never_trains_on_boid():
    episodes = [episode(f"m{i}") for i in range(10)] + [episode("m0"), episode("b", "boid")]
    train_matches = split_matches(episodes, seed=0)
    assert len(train_matches) == 8
    assert "b" not in train_matches


def test_live_rounds_are_repeated():
    episodes = [episode("a"), episode("b", "live")]
    assert sorted(epoch_order(episodes, live_weight=3, rng=random.Random(0))) == [0, 1, 1, 1]


def test_accuracy_skips_rounds_that_ended_earlier():
    correct = [np.array([False] * 99 + [True]), np.array([True] * 10)]
    assert accuracy_at(correct, 5) == 1.0
    assert accuracy_at(correct, 0.5) == 0.5
    assert accuracy_at(correct, 10) is None
    assert curve(correct)[-1] == 1.0


def test_heuristics_give_one_answer_per_tick():
    out = heuristic_correct([episode("a", ticks=12)])
    assert len(out) == 10
    assert all(c[0].shape == (12,) for c in out.values())


def test_train_runs_on_rounds_of_different_lengths():
    torch.manual_seed(0)
    episodes = [episode(f"m{i}", ticks=8 + i, seed=i) for i in range(4)]
    model = Guesser(hidden=8)
    train(model, episodes, epochs=2, batch_size=2, lr=1e-2, live_weight=1, device=torch.device("cpu"), seed=0)
