import numpy as np
import torch

from sheep_ml.adapt import MatchAdapter, fine_tune, mean_loss
from sheep_ml.data import Episode, collate
from sheep_ml.features import N_FEATURES, features
from sheep_ml.game import pick, simulate_game
from sheep_ml.model import Guesser, load, save, scores

N_SHEEP = 6


def random_states(ticks: int, seed: int = 0) -> torch.Tensor:
    rng = np.random.default_rng(seed)
    return torch.from_numpy(rng.uniform(0, 500, (1, ticks, N_SHEEP, 4)).astype(np.float32))


def test_features_shape():
    assert features(random_states(5)).shape == (1, 5, N_SHEEP, N_FEATURES)


def test_chunked_encode_matches_one_pass():
    torch.manual_seed(0)
    model = Guesser(hidden=16).eval()
    states = random_states(30)
    with torch.no_grad():
        full, _ = model.encode(features(states))
        first, hidden = model.encode(features(states[:, :12]))
        # one tick of overlap so the features of the new chunk see the tick before it
        rest, _ = model.encode(features(states[:, 11:])[:, 1:], hidden)
    assert torch.allclose(torch.cat([first, rest], dim=1), full, atol=1e-5)


def test_save_and_load_round_trip(tmp_path):
    model = Guesser(hidden=16)
    save(model, tmp_path, {"sim_version": 2})
    loaded, meta = load(tmp_path)
    assert meta["hidden"] == 16 and meta["sim_version"] == 2
    f = features(random_states(4))
    with torch.no_grad():
        assert torch.equal(model.eval()(f), loaded(f))


def test_pick_never_repeats():
    logits = torch.tensor([0.1, 5.0, 3.0])
    tried: set[int] = set()
    for _ in range(3):
        tried.add(pick(logits, tried))
    assert tried == {0, 1, 2}
    assert pick(logits, {1}) == 2


def test_simulate_game_uses_the_server_rule():
    logits = torch.zeros(100, 4)
    logits[:, 2] = 1.0
    assert simulate_game(logits, 2, every_ticks=20, max_ticks=100, max_guesses=3) == (True, 20)
    logits[:, 3] = 2.0
    assert simulate_game(logits, 2, every_ticks=20, max_ticks=100, max_guesses=3) == (True, 40)
    assert simulate_game(logits, 2, every_ticks=20, max_ticks=100, max_guesses=1) == (False, 100)
    assert simulate_game(logits, 0, every_ticks=60, max_ticks=100, max_guesses=3) == (False, 100)


def test_collate_pads_and_masks():
    short = Episode(np.ones((3, N_SHEEP, 4), np.float32), 1, "wander", "m", 0)
    long = Episode(np.ones((5, N_SHEEP, 4), np.float32), 2, "live", "m", 1)
    states, labels, mask = collate([short, long])
    assert states.shape == (2, 5, N_SHEEP, 4)
    assert labels.tolist() == [1, 2]
    assert mask.sum(1).tolist() == [3, 5]


def embedded_round(model: Guesser, seed: int) -> tuple[torch.Tensor, int]:
    with torch.no_grad():
        emb, _ = model.encode(features(random_states(20, seed)))
    return emb[0], seed % N_SHEEP


def test_fine_tune_without_steps_changes_nothing():
    model = Guesser(hidden=16)
    emb, _ = embedded_round(model, 1)
    tuned = fine_tune(model.head, model.head, [embedded_round(model, 1)], steps=0)
    with torch.no_grad():
        assert torch.equal(scores(tuned, emb), scores(model.head, emb))


def test_adapter_learns_and_rejects_a_broken_candidate():
    torch.manual_seed(0)
    model = Guesser(hidden=16)
    rnd = embedded_round(model, 3)

    adapter = MatchAdapter(model.head, steps=20, lr=1e-2)
    log = adapter.end_round(*rnd)
    assert log["next"] == "adapter" and log["gain"] is None
    assert mean_loss(adapter.head, [rnd]) < mean_loss(model.head, [rnd])

    broken = MatchAdapter(model.head, steps=5)
    emb, label = rnd
    assert broken.end_round(torch.full_like(emb, float("nan")), label)["next"] == "base"
    assert broken.head is model.head
