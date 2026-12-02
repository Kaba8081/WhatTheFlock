"""Hand made guessers from the notebooks. A model has to beat the best of them."""

import numpy as np
from sheep_ml.data import Episode
from sheep_protocol import ARENA_H, ARENA_W


def stats(x: np.ndarray) -> dict[str, np.ndarray]:
    """Simple signals a human might give away, per tick and sheep, from states of shape ticks, sheep, 4."""
    speed = np.hypot(x[..., 2], x[..., 3])
    heading = np.sign(np.round(x[..., 2:], 3))
    turned = np.zeros_like(speed)
    turned[1:] = np.any(heading[1:] != heading[:-1], axis=-1)
    centre = x[..., :2].mean(axis=1, keepdims=True)
    return {
        "speed": speed,
        "stopped": (speed < 1).astype(np.float32),
        "turns": turned,
        "dist_to_centre": np.linalg.norm(x[..., :2] - centre, axis=-1),
        "dist_to_wall": np.minimum.reduce([x[..., 0], ARENA_W - x[..., 0], x[..., 1], ARENA_H - x[..., 1]]),
    }


def running_mean(x: np.ndarray) -> np.ndarray:
    """Mean over ticks 0 to t, so the value at t only uses what was seen so far."""
    return np.cumsum(x, axis=0, dtype=np.float64) / np.arange(1, len(x) + 1)[:, None]


def heuristic_correct(episodes: list[Episode]) -> dict[str, list[np.ndarray]]:
    """For every heuristic, whether it pointed at the human at each tick of each round."""
    out: dict[str, list[np.ndarray]] = {}
    for e in episodes:
        for name, value in stats(e.states).items():
            mean = running_mean(value)
            out.setdefault(f"max {name}", []).append(mean.argmax(-1) == e.label)
            out.setdefault(f"min {name}", []).append(mean.argmin(-1) == e.label)
    return out
