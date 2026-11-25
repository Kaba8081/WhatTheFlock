"""
Server settings. Tunables live in `config.yaml`; the rest are constants.
TODO: some of these become client / room inputs later.
"""

from pathlib import Path
from typing import Literal

import yaml
from sheep_protocol import TICK_HZ

CONFIG_PATH = Path(__file__).resolve().parents[2] / "config.yaml"
REPO_ROOT = Path(__file__).resolve().parents[4]
UPLOAD_DIR = REPO_ROOT / "data" / "uploads" / "live"  # rounds from POST /rounds
_cfg = yaml.safe_load(CONFIG_PATH.read_text(encoding="utf-8"))

ROUND_S: int = _cfg["ROUND_S"]
N_SHEEP: int = _cfg["N_SHEEP"]
WATCHDOG_S: float = _cfg["WATCHDOG_S"]
AI_GUESS_S: float = _cfg["AI_GUESS_S"]
AI_MAX_GUESSES: int = _cfg["AI_MAX_GUESSES"]
AI_PREVIEW_S: float = _cfg["AI_PREVIEW_S"]
MODEL_DIR = REPO_ROOT / _cfg["MODEL_DIR"]

if ROUND_S < 1:
    raise ValueError(f"config.yaml: ROUND_S must be >= 1, got {ROUND_S}")
if not 2 <= N_SHEEP <= 1024:  # same bounds as the protocol's n_sheep
    raise ValueError(f"config.yaml: N_SHEEP must be 2..1024, got {N_SHEEP}")
if WATCHDOG_S <= 0:
    raise ValueError(f"config.yaml: WATCHDOG_S must be > 0, got {WATCHDOG_S}")
if AI_GUESS_S <= 0:
    raise ValueError(f"config.yaml: AI_GUESS_S must be > 0, got {AI_GUESS_S}")
if AI_MAX_GUESSES < 1:
    raise ValueError(f"config.yaml: AI_MAX_GUESSES must be >= 1, got {AI_MAX_GUESSES}")
if AI_PREVIEW_S <= 0:
    raise ValueError(f"config.yaml: AI_PREVIEW_S must be > 0, got {AI_PREVIEW_S}")

MAX_TICKS = ROUND_S * TICK_HZ
# Used when the client does not ask for a guesser.
GUESSER_MODE: Literal["human", "random", "pretrained", "dynamic"] = "random"
AI_GUESS_TICKS = max(1, round(AI_GUESS_S * TICK_HZ))
AI_PREVIEW_TICKS = max(1, round(AI_PREVIEW_S * TICK_HZ))


def guess_ticks(max_ticks: int, every: int | None = None, max_guesses: int | None = None) -> list[int]:
    """Ticks at which the ai guesses, the same rule as sheep_ml.game.guess_ticks."""
    every = every or AI_GUESS_TICKS
    return list(range(every, max_ticks, every))[: max_guesses or AI_MAX_GUESSES]
