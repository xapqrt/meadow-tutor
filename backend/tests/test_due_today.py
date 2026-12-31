"""1130 fire (queue row 76): due_today counts cards landing later the same
IST day, past and tomorrow excluded, malformed due strings skipped."""
from app import sarvam_features as sf


class StubSrs:
    def __init__(self, cards):
        self._cards = cards

    def all_cards(self):
        return self._cards


def card(due):
    return {"due": due, "interval_days": 1, "reps": 1, "history": []}


NOW = "2026-12-31T06:00:00+00:00"  # 11:30 IST


def test_due_today_counts_cards_landing_later_today():
    s = StubSrs({"a": card("2026-12-31T07:30:00+00:00")})  # 13:00 IST, same day
    out = sf.srs_stats(s, now=NOW)
    assert out["due"] == 0
    assert out["due_today"] == 1


def test_due_today_excludes_tomorrow_and_past():
    s = StubSrs({
        "a": card("2027-01-01T02:00:00+00:00"),  # 07:30 IST Jan 1
        "b": card("2026-12-31T05:00:00+00:00"),  # 10:30 IST, already due
    })
    out = sf.srs_stats(s, now=NOW)
    assert out["due"] == 1
    assert out["due_today"] == 0


def test_due_today_skips_malformed():
    s = StubSrs({"a": card("garbage"), "b": card("2026-12-31T07:30:00+00:00")})
    out = sf.srs_stats(s, now=NOW)
    assert out["due_today"] == 1
