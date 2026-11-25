from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch
from sheep_protocol import RoundUpload, decode_any, upload_states


@dataclass
class Episode:
    states: np.ndarray  # ticks, sheep, 4
    label: int
    source: str  # bot name, or live
    match_id: str
    round_no: int


def load(folders: list[Path]) -> list[Episode]:
    episodes = []
    for folder in folders:
        for path in sorted(Path(folder).glob("*.msgpack")):
            msg = decode_any(path.read_bytes())
            if isinstance(msg, RoundUpload):
                episodes.append(
                    Episode(upload_states(msg), msg.human_idx, msg.bot or msg.source, msg.match_id, msg.round_no)
                )
    sizes = {e.states.shape[1] for e in episodes}
    if len(sizes) > 1:
        raise ValueError(f"mixed flock sizes {sizes}, use one sheep count per dataset")
    return episodes


def collate(episodes: list[Episode]) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
    """Pads rounds to the longest one. Returns states, labels and a mask of the real ticks."""
    ticks = max(len(e.states) for e in episodes)
    n_sheep = episodes[0].states.shape[1]
    states = np.zeros((len(episodes), ticks, n_sheep, 4), np.float32)
    mask = np.zeros((len(episodes), ticks), bool)
    for i, e in enumerate(episodes):
        states[i, : len(e.states)] = e.states
        mask[i, : len(e.states)] = True
    labels = np.array([e.label for e in episodes])
    return torch.from_numpy(states), torch.from_numpy(labels), torch.from_numpy(mask)
