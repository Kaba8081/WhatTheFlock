import json
from pathlib import Path

import torch
import torch.nn.functional as F
from torch import nn

from .features import N_FEATURES


class Guesser(nn.Module):
    """One GRU shared by every sheep, then attention across the sheep of each tick, then a score per sheep."""

    def __init__(self, n_features: int = N_FEATURES, hidden: int = 64, heads: int = 4) -> None:
        super().__init__()
        self.inp = nn.Linear(n_features, hidden)
        self.gru = nn.GRU(hidden, hidden, batch_first=True)
        self.attn = nn.MultiheadAttention(hidden, heads, batch_first=True)
        self.norm = nn.LayerNorm(hidden)
        self.head = nn.Sequential(nn.Linear(hidden, hidden), nn.ReLU(), nn.Linear(hidden, 1))

    def encode(
        self, f: torch.Tensor, hidden: torch.Tensor | None = None
    ) -> tuple[torch.Tensor, torch.Tensor]:
        """Embeddings of shape batch, ticks, sheep, hidden plus the gru state to continue from."""
        batch, ticks, n_sheep, _ = f.shape
        z = self.inp(f).transpose(1, 2).reshape(batch * n_sheep, ticks, -1)
        h, hidden = self.gru(z, hidden)
        h = h.reshape(batch, n_sheep, ticks, -1).transpose(1, 2).reshape(batch * ticks, n_sheep, -1)
        h = self.norm(h + self.attn(h, h, h, need_weights=False)[0])
        return h.view(batch, ticks, n_sheep, -1), hidden

    def forward(self, f: torch.Tensor) -> torch.Tensor:
        emb, _ = self.encode(f)
        return scores(self.head, emb)


def scores(head: nn.Module, emb: torch.Tensor) -> torch.Tensor:
    return head(emb).squeeze(-1)


def masked_loss(logits: torch.Tensor, labels: torch.Tensor, mask: torch.Tensor) -> torch.Tensor:
    """Cross entropy over every real tick, padded ticks are skipped."""
    targets = labels[:, None].expand(mask.shape)
    return F.cross_entropy(logits[mask], targets[mask])


def save(model: Guesser, folder: Path, meta: dict) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    torch.save(model.state_dict(), folder / "model.pt")
    meta = {**meta, "n_features": model.inp.in_features, "hidden": model.inp.out_features}
    (folder / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")


def load(folder: Path, device: str = "cpu") -> tuple[Guesser, dict]:
    meta = json.loads((folder / "meta.json").read_text(encoding="utf-8"))
    model = Guesser(meta["n_features"], meta["hidden"])
    model.load_state_dict(torch.load(folder / "model.pt", map_location=device, weights_only=True))
    return model.to(device).eval(), meta
