from pathlib import Path

import torch

REPO_ROOT = Path(__file__).resolve().parents[4]


def repo_path(path: str) -> Path:
    """Relative paths are read from the repo root, because moon runs tasks inside apps/trainer."""
    p = Path(path)
    return p if p.is_absolute() else REPO_ROOT / p


def pick_device() -> torch.device:
    if torch.cuda.is_available():
        return torch.device("cuda")
    if torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")
