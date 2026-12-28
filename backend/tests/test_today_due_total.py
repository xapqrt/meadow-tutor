"""The desk headline counts SRS work too: a judge opening the seeded demo must
not read "Nothing due for review" while the deck has cards due (1345 fire)."""
from fastapi.testclient import TestClient

from app import dashboard, main
from app import sarvam_features as sf


def _seed_overdue_card(tmp_path):
    st = sf.Store(str(tmp_path / "sarvam_cards.json"))
    srs = sf.SRS(st)
    srs.add("Optics", "State Snell's law.", "n1 sin i = n2 sin r")
    data = st.read()
    key = next(iter(data["cards"]))
    data["cards"][key]["due"] = "2026-01-01T00:00:00+00:00"
    st.write(data)


def test_srs_due_today_counts_overdue_card(tmp_path, monkeypatch):
    _seed_overdue_card(tmp_path)
    monkeypatch.setenv("SARVAM_STORE_DIR", str(tmp_path))
    assert dashboard._srs_due_today() == 1


def test_srs_due_today_empty_store_is_zero(tmp_path, monkeypatch):
    monkeypatch.setenv("SARVAM_STORE_DIR", str(tmp_path))
    assert dashboard._srs_due_today() == 0


def test_today_due_total_includes_srs(tmp_path, monkeypatch):
    _seed_overdue_card(tmp_path)
    monkeypatch.setenv("SARVAM_STORE_DIR", str(tmp_path))
    out = dashboard.today()
    assert out["due_total"] >= 1
