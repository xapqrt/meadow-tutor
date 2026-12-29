"""Stranger try-path end-to-end: the 60-second no-setup loop a first-time visitor runs.

Proves on the throwaway test database (fresh-clone state) that the core loop works
through the real HTTP surface: add a card, see it on the deck, review it, watch the
scheduler move. Mirrors the Dec 29 live probe on a fresh-DB instance (run_log 5022).
"""
from __future__ import annotations

PROBE = {"topic": "probe", "question": "e2e probe: what fires this?", "answer": "the try-path test"}
KEY = PROBE["topic"] + "::" + PROBE["question"]


def test_try_path_add_deck_review(fake_llm):
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)

    # 1. A stranger adds a card through the plain POST (no setup, no key).
    added = client.post("/api/sarvam/cards", json=PROBE)
    assert added.status_code == 200
    key = added.json()["key"]
    assert key == KEY

    # 2. The card is on the deck read.
    deck = client.get("/api/sarvam/deckcards").json()
    keys = [c["key"] for c in deck["cards"]]
    assert key in keys
    card = deck["cards"][keys.index(key)]
    assert card["topic"] == PROBE["topic"] and card["reps"] == 0

    # 3. Reviewing it through the real endpoint moves the scheduler.
    reviewed = client.post("/api/sarvam/review", json={"key": key, "rating": "good"})
    assert reviewed.status_code == 200
    assert "due" in reviewed.json()

    after = client.get("/api/sarvam/deckcards").json()
    moved = next(c for c in after["cards"] if c["key"] == key)
    assert moved["reps"] == 1
    assert moved["interval_days"] >= 1
    assert moved["due"] > card["due"]


def test_try_path_rejects_unknown_key(fake_llm):
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    bad = client.post("/api/sarvam/review", json={"key": "nope:0", "rating": "good"})
    assert bad.status_code == 400
