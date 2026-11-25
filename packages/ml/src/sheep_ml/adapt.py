"""Per match adapter: the base model stays frozen and only a copy of its head learns from this player."""

import copy
import math
import time

import torch
import torch.nn.functional as F
from torch import nn

from .model import scores

Round = tuple[torch.Tensor, int]  # embeddings of shape ticks, sheep, hidden and the label
TICK_STRIDE = 10  # neighbouring ticks are nearly the same, every 10th keeps fine tuning fast


def round_loss(head: nn.Module, emb: torch.Tensor, label: int) -> torch.Tensor:
    logits = scores(head, emb)
    targets = torch.full((len(logits),), label, device=logits.device)
    return F.cross_entropy(logits, targets)


def mean_loss(head: nn.Module, rounds: list[Round]) -> float:
    with torch.no_grad():
        return sum(round_loss(head, emb, label).item() for emb, label in rounds) / len(rounds)


def fine_tune(
    head: nn.Module,
    base_head: nn.Module,
    rounds: list[Round],
    steps: int = 30,
    lr: float = 1e-3,
    anchor: float = 1e-2,
) -> nn.Module:
    """Trains a copy of head on rounds, pulled back toward base_head so a few rounds cannot ruin it."""
    tuned = copy.deepcopy(head)
    base_params = [p.detach() for p in base_head.parameters()]
    opt = torch.optim.Adam(tuned.parameters(), lr=lr)
    with torch.enable_grad():
        for _ in range(steps):
            loss = sum(round_loss(tuned, emb, label) for emb, label in rounds) / len(rounds)
            drift = sum(((p - b) ** 2).sum() for p, b in zip(tuned.parameters(), base_params))
            opt.zero_grad()
            (loss + anchor * drift).backward()
            opt.step()
    return tuned


class MatchAdapter:
    """Decides after every round whether the next round plays the adapted head or the base head."""

    def __init__(self, base_head: nn.Module, steps: int = 30, lr: float = 1e-3, anchor: float = 1e-2) -> None:
        self.base_head = base_head
        self.head = base_head
        self.candidate: nn.Module | None = None
        self.trained: nn.Module = base_head  # the head trained last round, kept even when it was rejected
        self.rounds: list[Round] = []
        self.steps = steps
        self.lr = lr
        self.anchor = anchor

    def end_round(self, emb: torch.Tensor, label: int) -> dict:
        start = time.perf_counter()
        emb = emb[::TICK_STRIDE]

        # neither head has trained on this round yet, so this is a fair check of the last update
        gain = None
        if self.candidate is not None:
            gain = mean_loss(self.base_head, [(emb, label)]) - mean_loss(self.candidate, [(emb, label)])

        self.rounds.append((emb, label))
        candidate = fine_tune(self.base_head, self.base_head, self.rounds, self.steps, self.lr, self.anchor)
        self.trained = candidate
        base_loss = mean_loss(self.base_head, self.rounds)
        adapter_loss = mean_loss(candidate, self.rounds)
        if math.isnan(adapter_loss) or adapter_loss > base_loss:
            candidate = None

        self.candidate = candidate
        use_adapter = candidate is not None and (gain is None or gain >= 0)
        self.head = candidate if use_adapter else self.base_head
        return {
            "steps": self.steps,
            "base_loss": round(base_loss, 4),
            "adapter_loss": round(adapter_loss, 4),
            "gain": None if gain is None else round(gain, 4),
            "next": "adapter" if use_adapter else "base",
            "ms": round((time.perf_counter() - start) * 1000, 1),
        }
