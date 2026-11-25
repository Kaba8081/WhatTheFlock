import random

import numpy as np
import pytest
from sheep_protocol import RoundEnd

from sheep_server.game.guesser import RandomGuesser
from sheep_server.game.models import FinishedRound, Round

N_SHEEP = 5


def states(ticks: int) -> np.ndarray:
    return np.random.default_rng(ticks).uniform(0, 500, (ticks, N_SHEEP, 4)).astype(np.float32)


def test_pick_never_repeats_and_start_round_resets():
    g = RandomGuesser(random.Random(0))
    g.start_round(3)
    assert sorted(g.pick(states(1))[0] for _ in range(3)) == [0, 1, 2]
    g.start_round(3)
    assert len(g.untried) == 3


def test_random_belief_is_uniform_over_untried():
    g = RandomGuesser(random.Random(0))
    g.start_round(N_SHEEP)
    idx, _ = g.pick(states(1))
    belief = g.belief(states(1))
    assert belief[idx] == 0 and belief.sum() == pytest.approx(1)


def test_random_probs_point_at_the_pick():
    g = RandomGuesser(random.Random(0))
    g.start_round(N_SHEEP)
    idx, probs = g.pick(states(1))
    assert probs.argmax() == idx and probs.sum() == 1


torch = pytest.importorskip("torch")
from sheep_ml.model import Guesser as Model  # noqa: E402

from sheep_server.game.model_guessers import DynamicGuesser, PretrainedGuesser  # noqa: E402


def test_pretrained_never_repeats_and_its_probs_sum_to_one():
    torch.manual_seed(0)
    g = PretrainedGuesser(Model(hidden=8).eval())
    g.start_round(N_SHEEP)
    all_states = states(40)
    picks = []
    for tick in (8, 16, 24, 32, 39):
        idx, probs = g.pick(all_states[: tick + 1])
        assert probs.argmax() == idx and probs.sum() == pytest.approx(1)
        picks.append(idx)
    assert sorted(picks) == list(range(N_SHEEP))


def test_pretrained_scores_in_chunks_like_one_pass():
    torch.manual_seed(0)
    model = Model(hidden=8).eval()
    all_states = states(30)
    chunked = PretrainedGuesser(model)
    chunked.start_round(N_SHEEP)
    chunked.pick(all_states[:10])
    one_pass = PretrainedGuesser(model)
    one_pass.start_round(N_SHEEP)
    chunked.tried.clear()
    assert np.allclose(chunked.pick(all_states)[1], one_pass.pick(all_states)[1], atol=1e-5)


def test_pretrained_belief_skips_tried_sheep():
    torch.manual_seed(0)
    g = PretrainedGuesser(Model(hidden=8).eval())
    g.start_round(N_SHEEP)
    idx, _ = g.pick(states(10))
    belief = g.belief(states(20))
    assert belief[idx] == 0 and belief.sum() == pytest.approx(1)


def test_dynamic_switches_to_the_adapted_head_and_reports_it():
    torch.manual_seed(0)
    model = Model(hidden=8).eval()
    g = DynamicGuesser(model)
    rnd = Round("m", 0, 1, N_SHEEP, 40, "dynamic", human_idx=2)
    end = RoundEnd(round_no=0, end_tick=40, reason="timeout", human_idx=2, human_guess=None, ai_guess=None)
    update = g.end_round(FinishedRound(rnd, states(40), end))
    assert g.head is g.adapter.head
    assert g.head is not model.head
    assert (update.hidden, update.n_points, update.next) == (8, 4, "adapter")
    assert len(update.weight_delta) == 8 * 8 * 4 and len(update.base_curve) == 4 * 4
