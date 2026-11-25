"""
Stream rules for one live round: tick order, input, timeout, and the AI guesser.
"""

import random
from typing import Literal

import numpy as np
from sheep_protocol import AiGuess, Inputs, RoundEnd, State, make_ai_guess, state_array

from sheep_server import settings
from .guesser import Guesser, RandomGuesser
from .models import Round


class StreamError(ValueError):
    """The client broke the stream rules. The connection gets rejected."""


class RoundRun:
    """
    Ticks run 0..max_ticks-1. The client sends one `state` per tick, in order,
    and `inputs` batches that cover every tick exactly once, also in order.

    Every `guess_every` ticks the AI picks a sheep it has not tried yet, at most `max_guesses` times.
    A pick of `human_idx` ends the round with reason "guess".
    Every `preview_every` ticks in between it sends what it believes without guessing.
    """

    def __init__(
        self,
        rnd: Round,
        guess_every: int | None = None,
        rng: random.Random | None = None,
        guesser: Guesser | None = None,
        max_guesses: int | None = None,
        preview_every: int | None = None,
    ) -> None:
        self.rnd = rnd
        self.guess_every = guess_every or settings.AI_GUESS_TICKS
        self.max_guesses = max_guesses or settings.AI_MAX_GUESSES
        self.preview_every = preview_every or settings.AI_PREVIEW_TICKS
        self.guesses = 0
        self.guesser = guesser or RandomGuesser(rng)
        self.guesser.start_round(rnd.n_sheep)
        self.states = np.empty(
            (rnd.max_ticks, rnd.n_sheep, 4), np.float32
        )  # [tick, sheep, x y vx vy]
        self.next_state = 0  # tick the next `state` frame must carry
        self.next_input = 0  # first tick not yet covered by `inputs`

    def on_state(self, msg: State) -> list[AiGuess | RoundEnd]:
        """Messages to send back for this tick. A `RoundEnd`, if any, is always last."""
        if msg.tick != self.next_state:
            raise StreamError(
                f"state tick out of order: expected {self.next_state}, got {msg.tick}"
            )
        if msg.n_sheep != self.rnd.n_sheep:
            raise StreamError(
                f"state has {msg.n_sheep} sheep, round has {self.rnd.n_sheep}"
            )

        self.states[msg.tick] = state_array(msg)
        self.next_state += 1

        out: list[AiGuess | RoundEnd] = []
        if msg.tick > 0 and msg.tick % self.guess_every == 0 and self.guesses < self.max_guesses:
            out = self._ai_pick(msg.tick)
            if isinstance(out[-1], RoundEnd):
                return out  # found the human: skip the timeout checks
        elif msg.tick > 0 and msg.tick % self.preview_every == 0:
            out = [make_ai_guess(msg.tick, self.guesser.belief(self.states[: msg.tick + 1]))]

        if self.next_state < self.rnd.max_ticks:
            return out
        if self.next_input != self.rnd.max_ticks:
            raise StreamError(
                f"round ended with inputs for {self.next_input} of {self.rnd.max_ticks} ticks"
            )

        return [*out, self._end("timeout")]

    def on_inputs(self, msg: Inputs) -> None:
        if msg.start_tick != self.next_input:
            raise StreamError(
                f"inputs start_tick out of order: expected {self.next_input}, got {msg.start_tick}"
            )

        end = msg.start_tick + msg.count
        if end > self.rnd.max_ticks:
            raise StreamError(
                f"inputs run to tick {end}, round has {self.rnd.max_ticks}"
            )
        self.next_input = end

    def abort(self) -> RoundEnd:
        return self._end("abort")

    def _ai_pick(self, tick: int) -> list[AiGuess | RoundEnd]:
        idx, probs = self.guesser.pick(self.states[: tick + 1])
        self.guesses += 1
        hit = idx == self.rnd.human_idx
        out: list[AiGuess | RoundEnd] = [make_ai_guess(tick, probs, final=hit, pick=idx)]
        if hit:
            out.append(self._end("guess", ai_guess=idx))
        return out

    def _end(
        self, reason: Literal["guess", "timeout", "abort"], ai_guess: int | None = None
    ) -> RoundEnd:
        # end_tick = ticks received: max_ticks on timeout, fewer on guess or abort.
        return RoundEnd(
            round_no=self.rnd.round_no,
            end_tick=self.next_state,
            reason=reason,
            human_idx=self.rnd.human_idx,
            human_guess=None,
            ai_guess=ai_guess,
        )
