"""End-to-end tests for Meadow Tutor v2 generational features:
- Stage mode + bi-directional stage_state in teacher turns
- Live Cognitive X-Ray + mental-model diff + ledger auto-marking
- Counterfactual Equation Compiler (SymPy physics/math violations)
- 10-second First-Move Radar gym + trigger X-Ray + skeleton clustering
- Formula Collapse DAG + One-Word Mutation Trap-Twins
- Overnight Study Director 0ms pre-compiled session bundles
- Mac-native Voice Director cue parser & TTS fallback
- Physics numeric relative tolerance in verify.py
"""
from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from conftest import BINOMIAL
from app import counterfactual, main, verify, voice


@pytest.fixture
def client(fake_llm):
    return TestClient(main.app)


def test_stage_mode_and_stage_state_stream(client, fake_llm):
    fake_llm.reply = (
        "[focus:stage] Drag θ past 45°.\n"
        "```ui\nconst [a, setA] = useState(30);\nreturn <Stage title=\"Test\"><Slider label=\"θ\" value={a} min={0} max={90} onChange={setA} /></Stage>;\n```\n"
        "```meta\n{\"concept\": \"Binomial Expansion\"}\n```"
    )
    r = client.post(
        f"/api/teach/{BINOMIAL}",
        json={"message": "teach me", "stage_mode": True, "stage_state": {"theta": 52, "slipped": True}},
    )
    assert r.status_code == 200
    events = [json.loads(line) for line in r.text.splitlines() if line.strip()]
    assert any(e.get("t") == "delta" for e in events)
    assert any(e.get("t") == "done" for e in events)
    # Confirm STAGE_MODE_INSTRUCTIONS and LIVE STAGE STATE were injected into the prompt
    assert any("STAGE MODE IS ACTIVE" in p for p in fake_llm.prompts)
    assert any("LIVE STAGE STATE" in p and "52" in p for p in fake_llm.prompts)


def test_cognitive_xray_flow_and_diff(client):
    r = client.post(f"/api/doc/{BINOMIAL}/xray/start", json={})
    assert r.status_code == 200
    pack = r.json()
    assert pack["run_id"] > 0
    assert len(pack["probes"]) >= 1

    # Answer first probe correctly & quickly, second probe wrongly (if present)
    responses = []
    for idx, p in enumerate(pack["probes"]):
        if idx == 0:
            responses.append({"id": p["id"], "choice": p.get("correct_index", 0), "seconds": 4.2})
        else:
            responses.append({"id": p["id"], "choice": (p.get("correct_index", 0) + 1) % 3, "seconds": 9.5})

    ev = client.post(f"/api/xray/{pack['run_id']}/evaluate", json={"responses": responses})
    assert ev.status_code == 200
    diff = ev.json()
    assert len(diff["mastered"]) >= 1
    assert diff["minutes_saved"] >= 7
    assert "COGNITIVE X-RAY" in diff["patch_prompt"]

    lat = client.get(f"/api/doc/{BINOMIAL}/xray/latest")
    assert lat.status_code == 200
    assert lat.json()["diff"]["run_id"] == pack["run_id"]


def test_counterfactual_compiler_detects_violations(client):
    presets = client.get("/api/counterfactual/presets")
    assert presets.status_code == 200
    assert len(presets.json()) >= 5

    # 1. Exact match -> no violations
    ok = client.post("/api/counterfactual/compile", json={
        "user_expr": "10 / r^2",
        "true_expr": "10 / r^2",
        "variable": "r",
        "domain": [0.5, 6.0],
    })
    assert ok.status_code == 200
    assert ok.json()["match"] is True
    assert ok.json()["violations"] == []

    # 2. Runaway energy blow-up (flipped sign in damped oscillator)
    blow = client.post("/api/counterfactual/compile", json={
        "user_expr": "exp(0.25*t) * cos(2*t)",
        "true_expr": "exp(-0.25*t) * cos(2*t)",
        "variable": "t",
        "domain": [0.0, 10.0],
    })
    assert blow.status_code == 200
    data = blow.json()
    assert data["match"] is False
    assert any(v["kind"] == "blowup" for v in data["violations"])

    # 3. Sign inversion
    inv = counterfactual.compile_counterfactual("-x^2", "x^2", variable="x", domain=(1.0, 5.0))
    assert inv["match"] is False
    assert any(v["kind"] == "sign" for v in inv["violations"])

    # 4. Constant scaling factor off
    scale = counterfactual.compile_counterfactual("2*t^2", "t^2", variable="t", domain=(0.0, 4.0))
    assert scale["match"] is False
    assert any(v["kind"] == "scale" for v in scale["violations"])

    # 5. Unsafe code injection rejected cleanly
    bad = client.post("/api/counterfactual/compile", json={
        "user_expr": "__import__('os').system('ls')",
        "true_expr": "t^2",
        "variable": "t",
    })
    assert bad.status_code == 400


def test_first_move_radar_round_and_attempt(client):
    r = client.post(f"/api/doc/{BINOMIAL}/radar/next", json={"skip": [], "use_llm": False})
    assert r.status_code == 200
    rd = r.json()
    assert rd["empty"] is False
    assert rd["time_limit"] == 10
    assert len(rd["options"]) == 4

    att = client.post(f"/api/doc/{BINOMIAL}/radar/attempt", json={
        "q_id": rd["q_id"],
        "choice": rd["correct_index"],
        "correct_index": rd["correct_index"],
        "seconds": 3.4,
        "picked_triggers": rd["triggers"][:1],
    })
    assert att.status_code == 200
    res = att.json()
    assert res["correct"] is True
    assert res["stats"]["total"] >= 1
    assert res["stats"]["accuracy"] == 1.0


def test_formula_collapse_dag_and_trap_twin(client):
    dag_r = client.get(f"/api/doc/{BINOMIAL}/formula-dag")
    assert dag_r.status_code == 200
    dag = dag_r.json()
    assert len(dag["roots"]) >= 1
    assert "derived" in dag

    trap_r = client.post(f"/api/doc/{BINOMIAL}/trap-twin", json={
        "question": "A block slides down a fixed smooth incline of angle 30 degrees. Find acceleration.",
        "solution": "a = g sin(30) = g/2",
    })
    assert trap_r.status_code == 200
    trap = trap_r.json()
    assert trap["mutated_question"]
    assert len(trap["options"]) >= 3


def test_overnight_study_director_bundle(client):
    prep = client.post("/api/overnight/prepare", json={"doc_id": BINOMIAL, "use_llm": False})
    assert prep.status_code == 200
    body = prep.json()
    assert body["ready"] is True
    sess = body["session"]
    assert sess["doc_id"] == BINOMIAL
    assert sess["lab"]["jsx"]
    assert sess["lab"]["director_script"]
    assert sess["xray"]["probes"]
    assert sess["formula_dag"]["roots"]

    # Instant 0ms fetch
    get_r = client.get(f"/api/overnight/session?doc_id={BINOMIAL}")
    assert get_r.status_code == 200
    assert get_r.json()["ready"] is True
    assert get_r.json()["session"]["target_idea"] == sess["target_idea"]


def test_voice_director_cue_parser_and_endpoint(client):
    script = "[focus:eq1] Watch the denominator. [animate:r 1->3] Triple the distance and E drops by 9. [pause:interact]"
    segs = voice.parse_director_script(script)
    assert len(segs) >= 2
    assert segs[0]["cues"][0] == {"kind": "focus", "arg": "eq1"}
    assert segs[1]["cues"][0] == {"kind": "animate", "arg": "r 1->3"}

    r = client.post("/api/voice/plan", json={"text": script})
    assert r.status_code == 200
    assert len(r.json()["segments"]) == len(segs)

    sp_r = client.post("/api/voice/speak", json={"text": script, "rate": 1.35})
    assert sp_r.status_code == 200


def test_verify_physics_numeric_tolerance():
    assert verify.check_numeric("9.81", "9.8", rel_tol=0.02) is True
    assert verify.check_numeric("10", "9.8", rel_tol=0.025) is True
    assert verify.check_numeric("12", "9.8", rel_tol=0.02) is False
