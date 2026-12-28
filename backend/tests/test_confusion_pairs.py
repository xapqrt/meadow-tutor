"""Confusion pairs: topics that keep tripping on the SAME question."""
import pytest
from fastapi.testclient import TestClient

from app import main, sarvam
from app.sarvam_features import MistakeDiary, confusion_pairs


class FakeStore:
    def __init__(self, rows=None):
        self._d = {"mistakes": rows or []}

    def read(self):
        return self._d

    def write(self, d):
        self._d = d


def diary(rows):
    d = MistakeDiary(FakeStore())
    for r in rows:
        d.add(r["topic"], r["question"], "a", "b")
    return d


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.delenv(sarvam.KEY_ENV, raising=False)
    monkeypatch.setenv("SARVAM_STORE_DIR", str(tmp_path))
    return TestClient(main.app)


def test_shared_question_forms_a_pair():
    rows = [{"topic": "Optics", "question": "state snells law"},
            {"topic": "Waves", "question": "state snells law"}]
    out = confusion_pairs(diary(rows))
    assert out["pairs"] == [{"topics": ["Optics", "Waves"], "shared_questions": 1}]


def test_same_topic_never_pairs_with_itself():
    rows = [{"topic": "Optics", "question": "q"},
            {"topic": "Optics", "question": "q"}]
    out = confusion_pairs(diary(rows))
    assert out["pairs"] == [] and out["total"] == 0


def test_normalization_ignores_case_and_whitespace():
    rows = [{"topic": "Optics", "question": "State  Snells   LAW"},
            {"topic": "Waves", "question": "state snells law"}]
    out = confusion_pairs(diary(rows))
    assert out["total"] == 1 and out["pairs"][0]["shared_questions"] == 1


def test_sorted_by_shared_count_desc():
    rows = [{"topic": "A", "question": "q1"}, {"topic": "B", "question": "q1"},
            {"topic": "C", "question": "q1"}, {"topic": "A", "question": "q2"},
            {"topic": "B", "question": "q2"}]
    out = confusion_pairs(diary(rows))
    assert out["pairs"][0]["topics"] == ["A", "B"] and out["pairs"][0]["shared_questions"] == 2


def test_known_pair_carries_a_contrast_note():
    rows = [{"topic": "Kinematics", "question": "for a body in equilibrium, what is the net force?"},
            {"topic": "Laws of motion", "question": "for a body in equilibrium, what is the net force?"}]
    out = confusion_pairs(diary(rows))
    row = out["pairs"][0]
    assert row["topics"] == ["Kinematics", "Laws of motion"]
    assert "net force zero" in row["contrast"]


def test_empty_diary():
    assert confusion_pairs(diary([])) == {"pairs": [], "total": 0}


def test_route_returns_pairs(client):
    from app.sarvam_routes import _store
    sf_store = _store("sarvam_mistakes.json")
    sf_store.write({"mistakes": [
        {"ts": "t", "topic": "Optics", "question": "lens formula", "my": "1", "correct": "2", "note": ""},
        {"ts": "t", "topic": "Waves", "question": "lens formula", "my": "1", "correct": "2", "note": ""},
    ]})
    r = client.get("/api/sarvam/confusion-pairs")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 1
    assert body["pairs"][0]["topics"] == ["Optics", "Waves"]

def test_known_pair_gets_contrast_note():
    rows = [{"topic": "Optics", "question": "lens formula"},
            {"topic": "Refraction", "question": "lens formula"}]
    out = confusion_pairs(diary(rows))
    assert out["pairs"][0]["contrast"].startswith("Optics")


def test_unknown_pair_has_no_contrast_key():
    rows = [{"topic": "Alpha", "question": "q1"}, {"topic": "Beta", "question": "q1"}]
    out = confusion_pairs(diary(rows))
    assert "contrast" not in out["pairs"][0]
