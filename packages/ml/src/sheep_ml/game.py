"""The server rule for ai guesses, so the server and the offline evaluation play the same game."""

import torch


def pick(logits: torch.Tensor, tried: set[int]) -> int:
    """The most likely sheep that was not tried yet."""
    masked = logits.clone()
    masked[list(tried)] = float("-inf")
    return int(masked.argmax())


def guess_ticks(every_ticks: int, max_ticks: int, max_guesses: int) -> list[int]:
    return list(range(every_ticks, max_ticks, every_ticks))[:max_guesses]


def simulate_game(
    logits: torch.Tensor, label: int, every_ticks: int, max_ticks: int, max_guesses: int
) -> tuple[bool, int]:
    """Plays one round from logits of shape ticks, sheep. Returns whether the ai won and the tick it ended."""
    max_ticks = min(max_ticks, len(logits))
    tried: set[int] = set()
    for tick in guess_ticks(every_ticks, max_ticks, max_guesses):
        idx = pick(logits[tick], tried)
        tried.add(idx)
        if idx == label:
            return True, tick
    return False, max_ticks
