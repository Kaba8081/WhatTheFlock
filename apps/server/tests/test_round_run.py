import numpy as np
import pytest
from sheep_protocol import Inputs, f32_to_bin, make_state

from sheep_server.game.models import Round
from sheep_server.game.round_run import RoundRun, StreamError


def make_run(max_ticks: int = 4, n_sheep: int = 3) -> RoundRun:
    rnd = Round(match_id="m", round_no=0, seed=1, n_sheep=n_sheep, max_ticks=max_ticks,
                guesser_mode="pretrained", human_idx=1)
    return RoundRun(rnd)


def state(tick: int, n: int = 3):
    return make_state(tick, np.zeros((n, 4), np.float32))


def inputs(start: int, count: int) -> Inputs:
    return Inputs(start_tick=start, count=count, data=f32_to_bin(np.zeros((count, 2), np.float32)))


def test_full_round_times_out():
    run = make_run()
    for t in range(3):
        assert run.on_state(state(t)) is None
    run.on_inputs(inputs(0, 4))  # the client flushes before the closing state
    end = run.on_state(state(3))
    assert end is not None
    assert (end.reason, end.end_tick, end.human_idx, end.round_no) == ("timeout", 4, 1, 0)
    assert end.human_guess is None and end.ai_guess is None


def test_state_out_of_order():
    run = make_run()
    run.on_state(state(0))
    with pytest.raises(StreamError, match="expected 1, got 2"):
        run.on_state(state(2))


def test_state_wrong_sheep_count():
    with pytest.raises(StreamError, match="2 sheep"):
        make_run().on_state(state(0, n=2))


def test_inputs_gap_and_overflow():
    run = make_run()
    with pytest.raises(StreamError, match="expected 0, got 2"):
        run.on_inputs(inputs(2, 2))
    with pytest.raises(StreamError, match="run to tick 5"):
        run.on_inputs(inputs(0, 5))


def test_missing_inputs_at_end():
    run = make_run()
    for t in range(3):
        run.on_state(state(t))
    with pytest.raises(StreamError, match="0 of 4"):
        run.on_state(state(3))


def test_abort_reports_ticks_received():
    run = make_run()
    run.on_state(state(0))
    run.on_state(state(1))
    end = run.abort()
    assert (end.reason, end.end_tick) == ("abort", 2)