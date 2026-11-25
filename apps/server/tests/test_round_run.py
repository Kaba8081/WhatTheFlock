import random

import numpy as np
import pytest
from sheep_protocol import AiGuess, Inputs, RoundEnd, ai_probs, f32_to_bin, make_state

from sheep_server.game.models import Round
from sheep_server.game.round_run import RoundRun, StreamError


def make_run(
    max_ticks: int = 4, n_sheep: int = 3, guess_every: int = 1000, max_guesses: int = 3, preview_every: int = 1000
) -> RoundRun:
    rnd = Round(
        match_id="m",
        round_no=0,
        seed=1,
        n_sheep=n_sheep,
        max_ticks=max_ticks,
        guesser_mode="pretrained",
        human_idx=1,
    )
    return RoundRun(
        rnd, guess_every=guess_every, rng=random.Random(0), max_guesses=max_guesses, preview_every=preview_every
    )


def state(tick: int, n: int = 3):
    return make_state(tick, np.zeros((n, 4), np.float32))


def inputs(start: int, count: int) -> Inputs:
    return Inputs(
        start_tick=start, count=count, data=f32_to_bin(np.zeros((count, 2), np.float32))
    )


def test_full_round_times_out():
    run = make_run()
    for t in range(3):
        assert run.on_state(state(t)) == []
    run.on_inputs(inputs(0, 4))  # the client flushes before the closing state
    [end] = run.on_state(state(3))
    assert isinstance(end, RoundEnd)
    assert (end.reason, end.end_tick, end.human_idx, end.round_no) == (
        "timeout",
        4,
        1,
        0,
    )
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


def test_ai_picks_distinct_sheep_until_it_finds_the_human():
    run = make_run(max_ticks=100, guess_every=2)
    out = []
    for t in range(100):
        out += run.on_state(state(t))  # no inputs sent: a guess end skips that check
        if out and isinstance(out[-1], RoundEnd):
            break

    end = out[-1]
    picks = out[:-1]
    assert all(isinstance(m, AiGuess) for m in picks) and picks
    idxs = [int(ai_probs(m).argmax()) for m in picks]
    assert len(set(idxs)) == len(idxs)  # never repeats
    assert idxs[-1] == 1 and 1 not in idxs[:-1]  # human_idx is only the last pick
    assert [m.final for m in picks] == [False] * (len(picks) - 1) + [True]
    assert [m.tick for m in picks] == list(
        range(2, 2 * len(picks) + 1, 2)
    )  # never at tick 0
    assert (end.reason, end.ai_guess, end.human_idx, end.human_guess) == (
        "guess",
        1,
        1,
        None,
    )
    assert end.end_tick == picks[-1].tick + 1


def test_states_are_kept_per_tick():
    run = make_run()
    run.on_state(make_state(0, np.full((3, 4), 1, np.float32)))
    run.on_state(make_state(1, np.full((3, 4), 2, np.float32)))
    assert run.states[0, 0, 0] == 1 and run.states[1, 0, 0] == 2


def test_ai_stops_guessing_after_max_guesses_and_sends_beliefs_in_between():
    run = make_run(max_ticks=20, n_sheep=10, guess_every=4, max_guesses=2, preview_every=2)
    out = []
    for t in range(20):
        run.on_inputs(inputs(t, 1))
        out += run.on_state(state(t, 10))
    guesses = [m for m in out if isinstance(m, AiGuess)]
    picks = [m for m in guesses if m.pick is not None]
    beliefs = [m for m in guesses if m.pick is None]
    assert [m.tick for m in picks] == [4, 8]
    assert [m.tick for m in beliefs] == [2, 6, 10, 12, 14, 16, 18]
    assert out[-1].reason == "timeout"
