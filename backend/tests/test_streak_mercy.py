"""Streak mercy: a freeze earned per 7 active days bridges one missed day."""
from app.sarvam_features import study_streak


class StubSrs:
    def __init__(self, ats):
        self._cards = {"k": {"history": [{"at": a} for a in ats]}}

    def all_cards(self):
        return self._cards


NOW = "2026-12-28T06:00:00"  # IST noon Dec 28, so today is Dec 28


def _day(d):
    return "2026-12-%02dT10:00:00" % d  # 15:30 IST, same IST date


def test_mercy_bridges_one_missed_day_when_freeze_earned():
    srs = StubSrs([_day(d) for d in range(10, 17)] + [_day(d) for d in range(18, 29)])
    st = study_streak(srs, now=NOW)
    assert st["current"] == 18  # 11 active + 7 active, Dec 17 bridged by the freeze
    assert st["freezes_earned"] == 2 and st["freezes_left"] == 1
    assert st["active_days"] == 18 and st["today_active"] is True


def test_mercy_without_a_freeze_the_missed_day_still_zeroes():
    srs = StubSrs([_day(d) for d in range(20, 26)] + [_day(27), _day(28)])
    st = study_streak(srs, now=NOW)
    assert st["current"] == 2  # a 6-day run never earned a freeze
    assert st["freezes_earned"] == 0 and st["freezes_left"] == 0


def test_mercy_bridges_twice_when_two_freezes_are_earned():
    srs = StubSrs(
        [_day(d) for d in range(1, 8)]
        + [_day(d) for d in range(9, 16)]
        + [_day(d) for d in range(17, 29)]
    )
    st = study_streak(srs, now=NOW)
    assert st["current"] == 26 and st["freezes_left"] == 2


def test_mercy_runs_out_and_the_next_gap_kills():
    srs = StubSrs(
        [_day(d) for d in range(10, 17)]
        + [_day(18), _day(19)]
        + [_day(d) for d in range(21, 29)]
    )
    st = study_streak(srs, now=NOW)
    assert st["current"] == 10  # 8 + 2, Dec 17 bridged, Dec 20 not
    assert st["freezes_left"] == 0


def test_streak_dead_when_the_tail_is_old():
    srs = StubSrs([_day(d) for d in range(10, 17)] + [_day(19), _day(20)])
    st = study_streak(srs, now=NOW)
    assert st["current"] == 0  # last active Dec 20, nothing since: dead


def test_next_freeze_in_counts_active_days_to_the_next_earned_freeze():
    srs = StubSrs([_day(d) for d in range(10, 17)] + [_day(d) for d in range(18, 29)])
    st = study_streak(srs, now=NOW)
    # span = 18 active + 1 bridge = 19, the next freeze lands at span 21
    assert st["next_freeze_in"] == 2


def test_next_freeze_in_starts_at_seven_from_zero():
    st = study_streak(StubSrs([]), now=NOW)
    assert st["next_freeze_in"] == 7
    srs2 = StubSrs([_day(d) for d in range(20, 26)] + [_day(27), _day(28)])
    st2 = study_streak(srs2, now=NOW)
    assert st2["next_freeze_in"] == 5  # span 2, five more active days reach 7
