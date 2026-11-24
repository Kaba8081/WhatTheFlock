import random

from sheep_server.game.guesser import RandomGuesser


def test_pick_never_repeats_and_start_round_resets():
    g = RandomGuesser(random.Random(0))
    g.start_round(3)
    assert sorted(g.pick() for _ in range(3)) == [0, 1, 2]
    g.start_round(3)
    assert len(g.untried) == 3
