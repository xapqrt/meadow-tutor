"""A fresh demo store must show the greeting chips: the seed plants 3 dated mocks (0330)."""
from app import demo_seed
from app import sarvam_features as sf
from app.sarvam_routes import _exam_store


def test_fresh_store_gets_three_dated_mocks(tmp_path, monkeypatch):
    monkeypatch.setenv("SARVAM_STORE_DIR", str(tmp_path))
    monkeypatch.delenv("JEE_DB", raising=False)  # a fresh demo boot has no JEE_DB; conftest always sets one
    assert demo_seed.seed_mock_history() is True
    hist = sf.mock_test_history(_exam_store())
    assert len(hist["tests"]) == 3
    days = sorted({t["date"][:10] for t in hist["tests"]})
    assert len(days) == 3
    from datetime import datetime, timedelta, timezone
    ist = datetime.now(timezone(timedelta(hours=5, minutes=30)))  # IST, no DST (tzdata dep avoided)
    windows = [
        sorted({(ist - timedelta(days=d)).date().isoformat() for d in (0, 1, 2)}),
        sorted({(ist - timedelta(days=d)).date().isoformat() for d in (1, 2, 3)}),  # midnight race
    ]
    assert days in windows, f"seed dates not IST-anchored: {days} not in {windows}"
    scores = [t["score"] for t in hist["tests"]]
    assert scores == sorted(scores) and scores[-1] > scores[0]  # trend up
    # a second boot call is a no-op: no duplicate rows
    assert demo_seed.seed_mock_history() is False
    assert len(sf.mock_test_history(_exam_store())["tests"]) == 3
