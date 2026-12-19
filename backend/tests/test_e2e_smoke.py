"""Full-stack end-to-end closed-loop smoke test for Meadow Tutor.

Exercises every major surface and feedback loop in one continuous flow:
  1. /api/bootstrap startup payload
  2. 45s Cognitive X-Ray start -> evaluate
  3. 10s First-Move Radar next -> attempt
  4. Sanity-Check drills + SymPy limit probe (including infinity & Unicode math)
  5. Ghost-Step faded derivation (Fade 1-3) + check
  6. Counterfactual equation compiler (violation detection + match)
  7. Formula Collapse DAG + Adversarial Trap-Twin
  8. Silly-Error Autopsy log -> Overnight Study Director re-compile targeting top_tax_mode
  9. StageUI 1-shot self-healing repair endpoint
  10. Voice Director status & cue plan
  11. 15s Exam Triage sprint & +4/-1 EV grading
"""
from __future__ import annotations

from conftest import BINOMIAL


def test_full_closed_loop_e2e_smoke(fake_llm, fresh_chapter):
    from fastapi.testclient import TestClient
    from app.main import app
    client = TestClient(app)
    # 1. Single-call bootstrap
    boot = client.get(f"/api/bootstrap?doc_id={BINOMIAL}")
    assert boot.status_code == 200
    bj = boot.json()
    assert "voice" in bj and "preflight" in bj

    # 2. X-Ray start -> evaluate
    xr = client.post(f"/api/doc/{fresh_chapter['mod']}/xray/start", json={})
    assert xr.status_code == 200
    pack = xr.json()
    answers = [{"id": p["id"], "choice": 0, "seconds": 3.2} for p in pack["probes"]]
    ev = client.post(f"/api/xray/{pack['run_id']}/evaluate", json={"responses": answers})
    assert ev.status_code == 200
    assert "patch_prompt" in ev.json()

    # 3. Radar next -> attempt
    rad = client.post(f"/api/doc/{BINOMIAL}/radar/next", json={"skip": [], "use_llm": False})
    assert rad.status_code == 200
    rj = rad.json()
    if not rj.get("empty"):
        att = client.post(
            f"/api/doc/{BINOMIAL}/radar/attempt",
            json={"q_id": rj["q_id"], "choice": rj["correct_index"], "correct_index": rj["correct_index"], "seconds": 4.1, "picked_triggers": []},
        )
        assert att.status_code == 200 and att.json()["correct"] is True

    # 4. Sanity drills + SymPy limit probe (with Unicode & infinity)
    sd = client.get("/api/accuracy/sanity-drills")
    assert sd.status_code == 200 and len(sd.json()) >= 1
    lim = client.post("/api/accuracy/sanity-limit", json={"expr": "1/x", "variable": "x", "point": "0", "expected": "∞"})
    assert lim.status_code == 200 and lim.json()["passed"] is True
    bad_lim = client.post("/api/accuracy/sanity-limit", json={"expr": "", "variable": "x", "point": "0", "expected": "0"})
    assert bad_lim.status_code == 400

    # 5. Ghost-Step derivation
    gh = client.get(f"/api/doc/{BINOMIAL}/ghost-step?fade=2")
    assert gh.status_code == 200 and len(gh.json()["steps"]) >= 3

    # 6. Counterfactual compiler (complex domain caught + Unicode match)
    cf_bad = client.post("/api/counterfactual/compile", json={"user_expr": "sqrt(-t)", "true_expr": "0.5*10*t**2", "variable": "t", "domain": [0, 5]})
    assert cf_bad.status_code == 200 and cf_bad.json()["match"] is False
    cf_ok = client.post("/api/counterfactual/compile", json={"user_expr": "0.5 * 10 * sin(π/6) * t²", "true_expr": "2.5 * t**2", "variable": "t", "domain": [0, 5]})
    assert cf_ok.status_code == 200 and cf_ok.json()["match"] is True

    # 7. Formula DAG
    dag = client.get(f"/api/doc/{BINOMIAL}/formula-dag")
    assert dag.status_code == 200 and len(dag.json()["roots"]) >= 1

    # 8. Closed-loop Autopsy -> Overnight targeting top_tax_mode
    log = client.post("/api/accuracy/autopsy", json={"doc_id": BINOMIAL, "concept": "General term", "mode": "algebra", "note": "dropped minus sign", "marks_lost": 5})
    assert log.status_code == 200
    prep = client.post("/api/overnight/prepare", json={"doc_id": BINOMIAL, "use_llm": False})
    assert prep.status_code == 200
    sess = prep.json()["session"]
    assert sess["top_tax_mode"] == "algebra"
    assert len(sess["sanity_drills"]) >= 1 and len(sess["chem"]["organic"]) >= 1

    # 9. StageUI self-healing repair endpoint
    fake_llm.json = [{"code": "return <Stage title='Fixed' />;"}]
    rep = client.post("/api/stage/repair", json={"code": "return <Stage title=", "error": "Unexpected token"})
    assert rep.status_code == 200 and "Fixed" in rep.json()["code"]

    # 10. Voice status & Director plan
    vs = client.get("/api/voice/status")
    assert vs.status_code == 200
    vp = client.post("/api/voice/plan", json={"text": "[animate:angle 20->72] Drag the slider. [pause:interact]"})
    assert vp.status_code == 200 and len(vp.json()["segments"]) >= 1

    # 11. Triage sprint & grade
    tr = client.get(f"/api/accuracy/triage?doc_id={BINOMIAL}&limit=4")
    assert tr.status_code == 200
    items = tr.json()["items"]
    assert len(items) >= 1
    gr = client.post(
        "/api/accuracy/triage/grade",
        json={"doc_id": BINOMIAL, "decisions": [{"q_id": it["q_id"], "pick": it["ideal_bucket"], "ideal_bucket": it["ideal_bucket"]} for it in items]},
    )
    assert gr.status_code == 200 and gr.json()["accuracy"] == 1.0
