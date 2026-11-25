"""Trains a guesser and saves it to a model folder."""

import argparse
import math
import random
import time

import torch
from sheep_ml.data import Episode, collate, load
from sheep_ml.features import features
from sheep_ml.model import Guesser, masked_loss, save
from sheep_ml.model import load as load_model
from sheep_protocol import SIM_VERSION

from .common import pick_device, repo_path

NEVER_TRAIN = {"boid"}  # the leak detector, a model must stay at chance on it
TEST_SHARE = 0.2


def split_matches(episodes: list[Episode], seed: int) -> set[str]:
    """Match ids to train on. A match is one player, so its rounds never end up on both sides."""
    matches = sorted({e.match_id for e in episodes if e.source not in NEVER_TRAIN})
    random.Random(seed).shuffle(matches)
    return set(matches[int(len(matches) * TEST_SHARE) :])


def epoch_order(episodes: list[Episode], live_weight: int, rng: random.Random) -> list[int]:
    order = [i for i, e in enumerate(episodes) for _ in range(live_weight if e.source == "live" else 1)]
    rng.shuffle(order)
    return order


def train(
    model: Guesser,
    episodes: list[Episode],
    epochs: int,
    batch_size: int,
    lr: float,
    live_weight: int,
    device: torch.device,
    seed: int,
) -> None:
    rng = random.Random(seed)
    steps_per_epoch = math.ceil(len(epoch_order(episodes, live_weight, rng)) / batch_size)
    opt = torch.optim.AdamW(model.parameters(), lr=lr)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=epochs * steps_per_epoch)
    start = time.time()
    for epoch in range(epochs):
        model.train()
        order = epoch_order(episodes, live_weight, rng)
        total = 0.0
        for i in range(0, len(order), batch_size):
            batch = [episodes[j] for j in order[i : i + batch_size]]
            states, labels, mask = (t.to(device) for t in collate(batch))
            loss = masked_loss(model(features(states)), labels, mask)
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            sched.step()
            total += loss.item() * len(batch)
        print(f"epoch {epoch}: loss {total / len(order):.3f} ({time.time() - start:.0f} s)")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", nargs="+", default=["data/datasets/run1"], help="dataset folders")
    parser.add_argument("--out", default="models/latest", help="model folder to write")
    parser.add_argument("--init", help="model folder to start from instead of random weights")
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--bs", type=int, default=16, help="batch size in rounds")
    parser.add_argument("--lr", type=float, help="peak learning rate, default 2e-3 or 5e-4 with --init")
    parser.add_argument("--hidden", type=int, default=64)
    parser.add_argument("--live-weight", type=int, default=1, help="sample live rounds this many times more often")
    parser.add_argument("--seed", type=int, default=0)
    args = parser.parse_args()

    torch.manual_seed(args.seed)
    device = pick_device()
    episodes = load([repo_path(d) for d in args.data])
    if not episodes:
        raise SystemExit(f"no rounds found in {args.data}")
    train_matches = split_matches(episodes, args.seed)

    if args.init:
        model, init_meta = load_model(repo_path(args.init))
        # the start model has seen these, so evaluate must keep treating them as training data
        train_matches |= set(init_meta["train_matches"])
    else:
        model = Guesser(hidden=args.hidden)
    model.to(device)
    lr = args.lr or (5e-4 if args.init else 2e-3)

    train_set = [e for e in episodes if e.match_id in train_matches and e.source not in NEVER_TRAIN]
    live = sum(e.source == "live" for e in train_set)
    print(f"training on {len(train_set)} rounds ({live} live) on {device}, lr {lr}")
    train(model, train_set, args.epochs, args.bs, lr, args.live_weight, device, args.seed)

    out = repo_path(args.out)
    meta = {
        "sim_version": SIM_VERSION,
        "data": args.data,
        "init": args.init,
        "epochs": args.epochs,
        "lr": lr,
        "live_weight": args.live_weight,
        "seed": args.seed,
        "train_matches": sorted(train_matches),
    }
    save(model.cpu(), out, meta)
    print(f"saved {out}")


if __name__ == "__main__":
    main()
