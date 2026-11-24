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
