"""
Server defaults.
TODO: some of these become client / room inputs later.
"""

from typing import Literal

from sheep_protocol import TICK_HZ

N_SHEEP = 30
MAX_TICKS = 60 * TICK_HZ  # 60 s
GUESSER_MODE: Literal["human", "pretrained", "dynamic"] = "pretrained"
