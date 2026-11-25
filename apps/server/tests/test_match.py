from typing import Literal

import numpy as np
from sheep_protocol import RoundEnd, make_state

from sheep_server import settings
from sheep_server.game.round_run import RoundRun
from sheep_server.game.match import Match


def test_rounds_increment_and_share_match_id():
    m = Match()
    a, b = m.next_round(), m.next_round()
    assert (a.round_no, b.round_no) == (0, 1)
    assert a.match_id == b.match_id == m.match_id


def test_label_hidden_from_guesser():
    rnd = Match().next_round()
    assert rnd.start_for("sheep").human_idx == rnd.human_idx
    assert rnd.start_for("guesser").human_idx is None


def finish(
    m: Match, reason: Literal["guess", "timeout", "abort"], ticks: int = 3
) -> None:
    rnd = m.next_round()
    run = RoundRun(rnd, guess_every=10**6, guesser=m.guesser)
    for t in range(ticks):
        run.on_state(make_state(t, np.zeros((rnd.n_sheep, 4), np.float32)))
    end = RoundEnd(
        round_no=rnd.round_no,
        end_tick=ticks,
        reason=reason,
        human_idx=rnd.human_idx,
        human_guess=None,
        ai_guess=None,
    )
    m.finish_round(run, end)


def test_finish_round_keeps_states_label_and_score():
    m = Match()
    finish(m, "guess")
    finish(m, "timeout")
    finish(m, "abort")  # not scored
    assert (m.score.ai, m.score.sheep) == (1, 1)
    first = m.finished[0]
    assert first.states.shape == (3, settings.N_SHEEP, 4)
    assert first.end.human_idx == first.rnd.human_idx


def test_each_round_resets_the_guesser():
    m = Match()
    RoundRun(m.next_round(), guesser=m.guesser)
    m.guesser.pick(np.zeros((1, settings.N_SHEEP, 4), np.float32))
    assert len(m.guesser.untried) == settings.N_SHEEP - 1
    RoundRun(m.next_round(), guesser=m.guesser)
    assert len(m.guesser.untried) == settings.N_SHEEP


def test_round_start_announces_the_ticks_the_ai_guesses_at():
    rnd = Match().next_round()
    announced = rnd.start_for("sheep").model_dump()["ai_guess_ticks"]
    assert announced == sorted(RoundRun(rnd).guess_ticks)
    assert len(announced) == settings.AI_MAX_GUESSES
