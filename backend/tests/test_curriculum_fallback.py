"""A stuck chapter map never spins forever: Today shows a fallback note with a retry.

Covers queue line 258 (stage stuck-state keyless fallback).
"""
import asyncio

import pytest

from app import curriculum, dashboard, llm


def test_build_map_empty_never_marks_built(monkeypatch):
    async def empty_ask(prompt, *, schema=None, model="balanced", timeout=300):
        return {"concepts": []}

    monkeypatch.setattr(llm, "ask", empty_ask)
    con = curriculum.db()
    with pytest.raises(RuntimeError):
        asyncio.run(curriculum.build_map(1))
    assert con.execute("SELECT COUNT(*) FROM built WHERE doc_id=1 AND what='map'").fetchone()[0] == 0
    assert con.execute("SELECT COUNT(*) FROM concepts WHERE doc_id=1").fetchone()[0] == 0


def test_build_fail_recorded_and_cleared():
    curriculum._record_fail(1, "map", "boom")
    assert curriculum.build_errors(1) == {"map": "boom"}
    curriculum._clear_fail(1, "map")
    assert curriculum.build_errors(1) == {}


def test_today_reports_map_error():
    curriculum._record_fail(1, "map", "map came back empty - no working model?")
    out = dashboard.today()
    ch = next(c for c in out["chapters"] if c["id"] == 1)
    assert ch["map_error"]
    curriculum._clear_fail(1, "map")


def test_today_flags_bogus_built_map():
    con = curriculum.db()
    con.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(1,'map',3,1.0)")
    con.execute("DELETE FROM concepts WHERE doc_id=1")
    con.commit()
    out = dashboard.today()
    ch = next(c for c in out["chapters"] if c["id"] == 1)
    assert ch["map_error"]
    con.execute("DELETE FROM built WHERE doc_id=1 AND what='map'")
    con.commit()


def test_remap_endpoint_clears_stuck_map():
    from fastapi.testclient import TestClient
    from app import main as appmod
    client = TestClient(appmod.app)
    con = curriculum.db()
    con.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(1,'map',3,1.0)")
    con.commit()
    r = client.post("/api/doc/1/remap")
    assert r.status_code == 200, r.text
    assert con.execute("SELECT COUNT(*) FROM built WHERE doc_id=1 AND what='map'").fetchone()[0] == 0
    assert "map" in r.json()["building"] or r.json()["building"] == []
