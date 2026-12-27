"""Review clock: accuracy per IST 4-hour window; tiny samples stay unrated."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # backend/

from app import sarvam_features as sf  # noqa: E402


class FakeSrs:
    def __init__(self, cards):
        self._cards = cards

    def all_cards(self):
        return self._cards


def test_review_clock_buckets_and_best():
    cards = {
        "k1": {"topic": "T", "history": [
            {"at": "2026-12-27T16:10:00+00:00", "rating": "good"},
            {"at": "2026-12-27T18:20:00+0000", "rating": "again"},
            {"at": "2026-12-27T17:00:00+00:00", "rating": "good"},
        ]},
        "k2": {"topic": "T", "history": [
            {"at": "2026-12-27T21:00:00+00:00", "rating": "easy"},
        ]},
    }
    out = sf.review_clock(FakeSrs(cards))
    by_window = {r["window"]: r for r in out["buckets"]}
    assert by_window["20-23"]["total"] == 3 and by_window["20-23"]["correct"] == 2
    assert by_window["20-23"]["accuracy"] == 66.7
    assert by_window["00-03"]["total"] == 1 and by_window["00-03"]["accuracy"] is None
    assert out["best"] == "20-23"
    assert out["total"] == 4
    assert out["verdict"] == "sharpest window 20-23 (66.7% correct)"


def test_review_clock_empty_and_bad_at():
    out = sf.review_clock(FakeSrs({"k": {"topic": "T", "history": []}}))
    assert out["total"] == 0 and out["best"] is None
    assert out["verdict"] == "not enough graded history yet"
    assert all(r["accuracy"] is None for r in out["buckets"])
    out2 = sf.review_clock(FakeSrs({"k": {"topic": "T", "history": [
        {"at": "garbage", "rating": "good"}, 5, {"rating": "good"}]}}))
    assert out2["total"] == 0
