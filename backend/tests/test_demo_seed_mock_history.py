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


def test_fresh_rows_carry_qid_timing(tmp_path, monkeypatch):
    monkeypatch.setenv("SARVAM_STORE_DIR", str(tmp_path))
    monkeypatch.delenv("JEE_DB", raising=False)
    assert demo_seed.seed_mock_history() is True
    t = sf.mock_test_history(_exam_store())["tests"][0]
    assert t["fastest_qid"] and isinstance(t["fastest_seconds"], (int, float))
    assert t["slowest_qid"] and isinstance(t["slowest_seconds"], (int, float))
    # second call stays a no-op once the fields are on (backfill finds nothing)
    assert t["elapsed_seconds"] and isinstance(t["elapsed_seconds"], (int, float))  # pace-delta chip has data
    assert demo_seed.seed_mock_history() is False


def test_pre0800_planted_store_gets_qid_backfill(tmp_path, monkeypatch):
    import time as _t
    monkeypatch.setenv("SARVAM_STORE_DIR", str(tmp_path))
    monkeypatch.delenv("JEE_DB", raising=False)
    from datetime import datetime, timedelta, timezone
    ist = datetime.now(timezone(timedelta(hours=5, minutes=30)))
    store = _exam_store()
    data = store.read()
    data["exams"] = [{"name": "JEE Mock Test",
                      "date": (ist - timedelta(days=1)).isoformat(),
                      "score": 7, "max": 24, "minutes": 45,
                      "per_subject": {"physics": {"score": 3, "max": 8},
                                      "chemistry": {"score": 1, "max": 8},
                                      "maths": {"score": 3, "max": 8}}}]
    store.write(data)
    _t.sleep(0.02)
    assert demo_seed.seed_mock_history() is True  # backfill path fires
    row = sf.mock_test_history(_exam_store())["tests"][0]
    assert row["fastest_qid"] and row["slowest_qid"] and row["slowest_seconds"]
    assert row["elapsed_seconds"] and isinstance(row["elapsed_seconds"], (int, float))  # backfill stamps pace too
    # a timed real submission is never stamped
    data = store.read()
    data["exams"].append({"name": "JEE Mock Test", "score": 9, "max": 24,
                          "minutes": 45, "elapsed_seconds": 1200.0,
                          "per_subject": {"physics": {"score": 4, "max": 8},
                                          "chemistry": {"score": 2, "max": 8},
                                          "maths": {"score": 3, "max": 8}}})
    store.write(data)
    assert demo_seed.seed_mock_history() is False
    rows = sf.mock_test_history(_exam_store())["tests"]
    assert rows[-1]["fastest_qid"] is None
    assert rows[-1]["elapsed_seconds"] == 1200.0  # a timed real submission is never restamped
