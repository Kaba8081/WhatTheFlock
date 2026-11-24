"""
Stream rules for one live round: tick order, input, timeout.
"""

from typing import Literal

from sheep_protocol import Inputs, RoundEnd, State

from .models import Round


class StreamError(ValueError):
    """The client broke the stream rules. The connection gets rejected."""


class RoundRun:
    """
    Ticks run 0..max_ticks-1. The client sends one `state` per tick, in order,
    and `inputs` batches that cover every tick exactly once, also in order.
    """

    def __init__(self, rnd: Round) -> None:
        self.rnd = rnd
        self.next_state = 0  # tick the next `state` frame must carry
        self.next_input = 0  # first tick not yet covered by `inputs`

    def on_state(self, msg: State) -> RoundEnd | None:
        """A `RoundEnd` once the last tick has arrived, else None."""
        if msg.tick != self.next_state:
            raise StreamError(
                f"state tick out of order: expected {self.next_state}, got {msg.tick}"
            )
        if msg.n_sheep != self.rnd.n_sheep:
            raise StreamError(
                f"state has {msg.n_sheep} sheep, round has {self.rnd.n_sheep}"
            )

        self.next_state += 1
        if self.next_state < self.rnd.max_ticks:
            return None
        if self.next_input != self.rnd.max_ticks:
            raise StreamError(
                f"round ended with inputs for {self.next_input} of {self.rnd.max_ticks} ticks"
            )

        return self._end("timeout")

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

    def _end(self, reason: Literal["timeout", "abort"]) -> RoundEnd:
        # end_tick = ticks received: max_ticks on timeout, fewer on abort.
        return RoundEnd(
            round_no=self.rnd.round_no,
            end_tick=self.next_state,
            reason=reason,
            human_idx=self.rnd.human_idx,
            human_guess=None,
            ai_guess=None,
        )
