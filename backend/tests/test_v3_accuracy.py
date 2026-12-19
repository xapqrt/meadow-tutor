"""End-to-end backend tests for Meadow Tutor v3 accuracy & speed engines."""
from __future__ import annotations

import asyncio

import pytest
from fastapi.testclient import TestClient

from conftest import BINOMIAL
from app import main


@pytest.fixture
def client(fake_llm):
    return TestClient(main.app)


def test_sanity_check_reflex_drills_and_sympy_limit(client):
    drills = client.get("/api/accuracy/sanity-drills")
    assert drills.status_code == 200
    assert len(drills.json()) >= 5

    ok = client.post("/api/accuracy/sanity-limit", json={
        "expr": "sin(x)/x", "variable": "x", "point": "0", "expected": "1"
    })
    assert ok.status_code == 200
    assert ok.json()["passed"] is True

    bad = client.post("/api/accuracy/sanity-limit", json={
        "expr": "cos(x)", "variable": "x", "point": "0", "expected": "0"
    })
    assert bad.status_code == 200
    assert bad.json()["passed"] is False


def test_ghost_step_faded_derivation_levels(client):
    g1 = client.get(f"/api/doc/{BINOMIAL}/ghost-step?fade=1")
    assert g1.status_code == 200
    d1 = g1.json()
    assert sum(1 for s in d1["steps"] if s["blank"]) == 1

    g3 = client.get(f"/api/doc/{BINOMIAL}/ghost-step?fade=3")
    assert g3.status_code == 200
    assert sum(1 for s in g3.json()["steps"] if s["blank"]) == 3

    pivot = next(s for s in d1["steps"] if s["blank"])
    chk = client.post(f"/api/doc/{BINOMIAL}/ghost-step/check", json={
        "deriv_id": d1["id"], "step_idx": pivot["idx"], "answer": "(n+1)*x/(1+x)" if "binomial" in d1["id"] else "v/R"
    })
    assert chk.status_code == 200
    assert chk.json()["correct"] is True


def test_error_autopsy_and_preflight_checklist(client):
    r1 = client.post("/api/accuracy/autopsy", json={
        "doc_id": BINOMIAL, "concept": "Rotational", "mode": "misread", "note": "read diameter as radius", "marks_lost": 5
    })
    r2 = client.post("/api/accuracy/autopsy", json={
        "doc_id": BINOMIAL, "concept": "Rotational", "mode": "algebra", "note": "dropped factor of 1/2", "marks_lost": 5
    })
    assert r1.status_code == 200 and r2.status_code == 200

    pf = client.get(f"/api/accuracy/preflight?doc_id={BINOMIAL}")
    assert pf.status_code == 200
    data = pf.json()
    assert data["total_marks_lost"] >= 10
    assert len(data["checklist"]) >= 2


def test_triage_sprint_and_ev_grading(client):
    sp = client.get(f"/api/accuracy/triage?doc_id={BINOMIAL}&limit=4")
    assert sp.status_code == 200
    items = sp.json()["items"]
    assert len(items) >= 1

    decisions = [{"q_id": it["q_id"], "pick": it["ideal_bucket"], "ideal_bucket": it["ideal_bucket"]} for it in items]
    gr = client.post("/api/accuracy/triage/grade", json={"doc_id": BINOMIAL, "decisions": decisions})
    assert gr.status_code == 200
    res = gr.json()
    assert res["accuracy"] == 1.0
    assert res["ev_gain"] > 0


def test_chem_organic_and_inorganic_endpoints(client):
    org = client.get("/api/chem/organic")
    inorg = client.get("/api/chem/inorganic")
    assert org.status_code == 200 and len(org.json()) >= 3
    assert inorg.status_code == 200 and len(inorg.json()) >= 5


def test_voice_status_and_overnight_v3_bundle(db, fresh_chapter):
    from fastapi.testclient import TestClient
    from app.main import app
    from app import overnight

    c = TestClient(app)
    vs = c.get("/api/voice/status")
    assert vs.status_code == 200
    assert vs.json()["engine"] in {"mlx_kokoro", "macos_say", "web_speech"}

    bundle = asyncio.run(overnight.prepare_session(doc_id=fresh_chapter["mod"], use_llm=False))
    assert "sanity_drills" in bundle and len(bundle["sanity_drills"]) >= 1
    assert "ghost_derivation" in bundle and len(bundle["ghost_derivation"]["steps"]) >= 3
    assert "preflight" in bundle and "checklist" in bundle["preflight"]
    assert "chem" in bundle and len(bundle["chem"]["organic"]) >= 1 and len(bundle["chem"]["inorganic"]) >= 1
    assert "useStageParam" in bundle["lab"]["jsx"]


def test_fuzzer_edge_cases():
    from app import counterfactual, accuracy
    # 1. Complex/undefined domain must never falsely match reality
    r = counterfactual.compile_counterfactual("sqrt(-t)", "0.5*10*t**2", "t", (0.0, 5.0))
    assert r["match"] is False
    assert any(v["kind"] == "domain" for v in r["violations"])
    # 2. Mac Unicode math symbols normalize cleanly
    u = counterfactual.compile_counterfactual("0.5 * 10 * sin(π/6) * t²", "2.5 * t**2", "t", (0.0, 5.0))
    assert u["match"] is True
    # 3. Infinity limit equality works cleanly
    lim = accuracy.check_limit_invariant("1/x", "x", "0", "oo")
    assert lim["passed"] is True


def test_verify_unicode_radicals():
    from app import verify
    assert verify.check("√2/2", "1/sqrt(2)") is True
    assert verify.check("½*g*t²", "0.5*g*t^2") is True
    assert verify.check("sin(θ)² + cos(θ)²", "1") is True
