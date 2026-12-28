"""Deck-build per-card source note: which note each card came from."""
import pytest
from fastapi.testclient import TestClient

from app import main, sarvam
from app.sarvam import BaseSarvam
from app.sarvam_features import deck_build


class SourceProvider(BaseSarvam):
    """A provider that answers with sources itself."""

    def chat_json(self, messages, max_tokens=None):
        return {"cards": [
            {"front": "Q1", "back": "A1", "source": "module p.4: snells law"},
            {"front": "Q2", "back": "A2"},
        ]}


class PlainProvider(BaseSarvam):
    def chat_json(self, messages, max_tokens=None):
        return {"cards": [{"front": "Q1", "back": "A1"}, {"front": "Q2", "back": "A2"}]}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.delenv(sarvam.KEY_ENV, raising=False)
    monkeypatch.setenv("SARVAM_STORE_DIR", str(tmp_path))
    return TestClient(main.app)


def test_provider_source_is_kept():
    built = deck_build("Optics", count=5, provider=SourceProvider(), notes_text="module p.4 line one")
    assert built["cards"][0]["source"] == "module p.4: snells law"


def test_missing_source_falls_back_to_a_note_line():
    notes = "module p.4: snells law from the module sheet"
    built = deck_build("Optics", count=5, provider=SourceProvider(), notes_text=notes)
    assert built["cards"][1]["source"] == "from your notes: module p.4: snells law from the module sheet"


def test_no_notes_no_source_key():
    built = deck_build("Optics", count=5, provider=PlainProvider())
    assert all("source" not in c for c in built["cards"])


def test_route_returns_sources_when_notes_given(client):
    notes = "snells law: n1 sin i = n2 sin r, from the module sheet page four"
    r = client.post("/api/sarvam/deck-build", json={"topic": "Optics", "count": 3, "notes": notes})
    assert r.status_code == 200
    body = r.json()
    assert body["added"] >= 1
    for c in body["cards"]:
        assert c["source"].startswith("from your notes:")


def test_prompt_carries_the_notes():
    seen = {}

    class Spy(PlainProvider):
        def chat_json(self, messages, max_tokens=None):
            seen["content"] = messages[0]["content"]
            return super().chat_json(messages, max_tokens=max_tokens)

    deck_build("Optics", count=5, provider=Spy(), notes_text="page one of the module")
    assert "page one of the module" in seen["content"]
