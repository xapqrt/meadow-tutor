"""28-day streak grid: one cell per day, active when graded that day."""
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # backend/

from app import main  # noqa: E402
from app import sarvam  # noqa: E402
from app import sarvam_features as sf  # noqa: E402
from app.sarvam_features import study_streak_grid  # noqa: E402


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.delenv(sarvam.KEY_ENV, raising=False)
    monkeypatch.setenv("SARVAM_STORE_DIR", str(tmp_path))
    return TestClient(main.app)


class StubSrs:
    def __init__(self, ats):
        self._cards = {"k": {"history": [{"at": a} for a in ats]}}

    def all_cards(self):
        return self._cards


NOW = "2026-12-28T06:00:00"  # IST morning Dec 28, so today is Dec 28


def _day(d):
    return "2026-12-%02dT10:00:00" % d


def test_grid_is_28_cells_oldest_first():
    g = study_streak_grid(StubSrs([_day(20), _day(28)]), now=NOW)
    assert g["days"] == 28 and len(g["cells"]) == 28
    assert g["cells"][0]["date"] == "2026-12-01"
    assert g["cells"][-1]["date"] == "2026-12-28"


def test_grid_marks_only_graded_days_active():
    g = study_streak_grid(StubSrs([_day(20), _day(28)]), now=NOW)
    assert g["cells"][19]["date"] == "2026-12-20" and g["cells"][19]["active"] is True
    assert g["cells"][27]["active"] is True
    assert g["cells"][18]["active"] is False and g["cells"][20]["active"] is False
    assert g["active_cells"] == 2


def test_grid_empty_history_all_inactive():
    g = study_streak_grid(StubSrs([]), now=NOW)
    assert g["active_cells"] == 0
    assert all(c["active"] is False for c in g["cells"])


def test_grid_counts_reviews_per_day():
    g = study_streak_grid(StubSrs([_day(20), _day(20), _day(28)]), now=NOW)
    assert g["cells"][19]["count"] == 2
    assert g["cells"][27]["count"] == 1
    assert g["cells"][18]["count"] == 0
    assert g["active_cells"] == 2


def test_grid_route(client):
    r = client.get("/api/sarvam/streak_grid")
    assert r.status_code == 200
    body = r.json()
    assert body["days"] == 28 and len(body["cells"]) == 28
    assert isinstance(body["active_cells"], int)
