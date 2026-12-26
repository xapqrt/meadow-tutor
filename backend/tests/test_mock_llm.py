"""Keyless mock: with no agy CLI on the machine, chat and lesson routes still answer."""
from fastapi.testclient import TestClient

from app import llm, main

CHATLIKE = {"type": "object", "properties": {"text": {"type": "string"}, "graded": {"type": "boolean"}}, "required": ["text"]}
LESSONLIKE = {"type": "object", "properties": {"concept": {"type": "string"}, "blocks": {"type": "array"}}, "required": ["concept", "blocks"]}


def test_mock_chat_reply():
    prompt = "Current concept: Simple harmonic motion\nRecent chat:\n\nStudent: why is acceleration negative in SHM?\n"
    out = llm._mock_ask(prompt, CHATLIKE, "fast")
    assert out["text"].startswith("Mock tutor")
    assert "acceleration" in out["text"]
    assert set(out) == {"text"}


def test_mock_lesson_blocks():
    prompt = "Subject: Physics. Chapter: Oscillations.\nExcerpt:\npage one: alpha and beta ideas\n"
    out = llm._mock_ask(prompt, LESSONLIKE, "balanced")
    assert out["concept"] == "Mock concept"
    assert [b["type"] for b in out["blocks"]] == ["explain", "recap"]


def test_chat_route_keyless(db, monkeypatch):
    monkeypatch.setattr(llm, "_HAS_AGY", False)
    c = TestClient(main.app)
    r = c.post("/api/chat", json={"doc_id": 1, "message": "why is acceleration negative in SHM?"})
    assert r.status_code == 200, r.text
    assert r.json()["text"].startswith("Mock tutor")
    msgs = c.get("/api/doc/1/messages").json()
    assert msgs[-1]["role"] == "tutor"
    assert msgs[-1]["text"] == r.json()["text"]
    # the tutor row must carry kind=turn so the chat history actually renders it;
    # with the schema default (text) the reply was persisted but invisible
    assert msgs[-1]["kind"] == "turn"
    assert msgs[-2]["role"] == "student" and msgs[-2]["kind"] == "text"
    assert msgs[-2]["text"] == "why is acceleration negative in SHM?"


def test_lesson_route_keyless(db, monkeypatch):
    monkeypatch.setattr(llm, "_HAS_AGY", False)
    r = TestClient(main.app).post("/api/lesson", json={"doc_id": 1, "start_page": 1, "count": 2, "force": True})
    assert r.status_code == 200, r.text
    assert r.json()["blocks"][0]["type"] == "explain"
