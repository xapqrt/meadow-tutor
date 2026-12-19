"""Tests for all Neuro-Symbolic learning engines (FIRe+RPKT, POE Diff, Step Microscope, ARTS, VariantMatrix, FramePhaseSync, MolBench, CBM)."""
from __future__ import annotations

import math

import pytest
from fastapi.testclient import TestClient
from app.main import app


@pytest.fixture
def client(db):
    return TestClient(app)


def test_neuro_capabilities(client):
    r = client.get("/api/neuro/capabilities")
    assert r.status_code == 200
    d = r.json()
    assert d["sympy"] is True
    assert d["scipy"] is True
    assert d["os"] in ("linux", "darwin", "windows")


def test_fire_and_rpkt_flow(client, fresh_chapter):
    doc_id = fresh_chapter["mod"]
    r = client.post(f"/api/doc/{doc_id}/fire/sync", json={
        "edges": [
            {"from": "Dot Product", "to": "Work-Energy Theorem", "weight": 0.8},
            {"from": "Work-Energy Theorem", "to": "Rolling on Incline", "weight": 0.9},
            {"from": "Torque", "to": "Rolling on Incline", "weight": 0.85},
        ]
    })
    assert r.status_code == 200
    assert r.json()["synced"] == 3

    # Domino targets should rank Rolling on Incline #1
    dom = client.get(f"/api/doc/{doc_id}/fire/domino").json()["targets"]
    assert dom[0]["node"] == "Rolling on Incline"
    assert dom[0]["total_credit"] == 1.75

    # Passing Rolling on Incline trickles downward to Work-Energy, Torque, and Dot Product
    tr = client.post(f"/api/doc/{doc_id}/fire/trickle", json={"node_id": "Rolling on Incline", "passed": True}).json()
    assert tr["direction"] == "downward_credit"
    nodes = {p["node"]: p["weight"] for p in tr["propagated"]}
    assert "Work-Energy Theorem" in nodes
    assert "Torque" in nodes
    assert "Dot Product" in nodes and abs(nodes["Dot Product"] - 0.72) < 0.01

    # RPKT chain walks L1 -> L2 down from Rolling on Incline
    rp = client.get(f"/api/doc/{doc_id}/rpkt", params={"node": "Rolling on Incline"}).json()
    assert len(rp["steps"]) >= 2
    assert rp["steps"][0]["level"] == "L1"


def test_sketch_poe_topological_diff(client):
    # Matching sin(x) sketch
    good_pts = [[x, math.sin(x)] for x in [i * 0.2 for i in range(32)]]
    r1 = client.post("/api/neuro/sketch-diff", json={"points": good_pts, "truth_expr": "sin(x)", "domain": [0, 6.28]})
    assert r1.status_code == 200
    assert r1.json()["signMismatchIntervals"] == []

    # Inverted -sin(x) sketch should flag sign mismatch
    bad_pts = [[x, -math.sin(x)] for x in [i * 0.2 for i in range(32)]]
    r2 = client.post("/api/neuro/sketch-diff", json={"points": bad_pts, "truth_expr": "sin(x)", "domain": [0, 6.28]})
    assert r2.status_code == 200
    assert len(r2.json()["signMismatchIntervals"]) >= 1


def test_step_counterexample_microscope(client):
    # Exact equivalence
    r_eq = client.post("/api/neuro/step-verify", json={"step_from": "2*x + 4 = 10", "step_to": "x = 3"})
    assert r_eq.status_code == 200
    assert r_eq.json()["glyph"] == "≡"

    # Extraneous root from squaring: sqrt(x + 2) = x  ==>  x + 2 = x^2 (introduces x = -1!)
    r_ext = client.post("/api/neuro/step-verify", json={"step_from": "sqrt(x + 2) = x", "step_to": "x + 2 = x^2"})
    assert r_ext.status_code == 200
    assert r_ext.json()["status"] == "extraneous"
    assert r_ext.json()["glyph"] == "⇒"
    assert r_ext.json()["witness"] is not None

    # Lost root from dividing by x: x^2 = 3*x  <==  x = 3 (drops x = 0!)
    r_lost = client.post("/api/neuro/step-verify", json={"step_from": "x^2 = 3*x", "step_to": "x = 3"})
    assert r_lost.status_code == 200
    assert r_lost.json()["status"] == "lost_roots"
    assert r_lost.json()["glyph"] == "⇐"
    assert r_lost.json()["witness"]["x"] == 0.0


def test_arts_plm_scheduler(client, fresh_chapter):
    doc_id = fresh_chapter["mod"]
    al = client.post(f"/api/doc/{doc_id}/arts/align", json={"family_id": "pv_ts_cycle"})
    assert al.status_code == 200 and al.json()["aligned"] is True

    # 3 consecutive fast hits under 4000 ms retire the family
    for i in range(3):
        res = client.post(f"/api/doc/{doc_id}/arts/record", json={
            "family_id": "pv_ts_cycle", "correct": True, "rt_ms": 2400.0
        }).json()
        assert res["streak_fast"] == i + 1
    assert res["retired"] is True


def test_variant_matrices_and_mechanics_and_mol(client):
    vm = client.get("/api/neuro/variant-matrices").json()["matrices"]
    assert len(vm) >= 3
    assert any(m["id"] == "cft_spin" for m in vm)

    # Bead on hoop bifurcation
    m1 = client.post("/api/neuro/mechanics", json={"system_id": "bead_hoop", "params": {"omega": 5.0}}).json()
    assert len(m1["trajectory"]["t"]) == 160
    assert "rotating" in m1["trajectory"]["realSpaceByFrame"]
    assert "lab" in m1["trajectory"]["realSpaceByFrame"]

    # Crossed E perp B
    m2 = client.post("/api/neuro/mechanics", json={"system_id": "crossed_eb"}).json()
    assert "com" in m2["eomLatexByFrame"]

    # Curved-arrow octet violation vs valid concerted SN2
    bad_arr = client.post("/api/neuro/mol/arrows", json={
        "scenario": "sn2_ch3br",
        "arrows": [{"sourceType": "lone_pair", "sourceIdx": 0, "targetType": "atom", "targetIdx": 1, "moveType": "two_electron"}],
    }).json()
    assert bad_arr["valid"] is False
    assert bad_arr["violation"] == "octet"

    ok_arr = client.post("/api/neuro/mol/arrows", json={
        "scenario": "sn2_ch3br",
        "arrows": [
            {"sourceType": "lone_pair", "sourceIdx": 0, "targetType": "atom", "targetIdx": 1, "moveType": "two_electron"},
            {"sourceType": "bond", "sourceIdx": 1, "targetType": "atom", "targetIdx": 2, "moveType": "two_electron"},
        ],
    }).json()
    assert ok_arr["valid"] is True

    # 72-frame conformer scan
    conf = client.get("/api/neuro/mol/conformer", params={"molecule": "butane"}).json()
    assert len(conf["frames"]) == 72
    anti = next(f for f in conf["frames"] if f["dihedralDeg"] == 180)
    syn = next(f for f in conf["frames"] if f["dihedralDeg"] == 0)
    assert anti["mmffEnergyKcal"] < syn["mmffEnergyKcal"]


def test_cbm_and_hypercorrection_quarantine(client):
    # High-confidence blunder (tier 3, wrong) -> quarantined for Day +2 and Day +7
    r = client.post("/api/neuro/cbm/log", json={
        "item_id": "q_rot_1", "certainty_tier": 3, "correct": False,
        "chapter": "Rotational Motion", "concept": "Pure rolling on wedge",
        "causal_note": "Forgot pseudo-force torque in wedge frame",
    }).json()
    assert r["quarantined"] is True
    assert r["retest_days"] == [2, 7]
    assert r["actual_marks"] == -2.0

    stats = client.get("/api/neuro/cbm/stats").json()
    assert stats["total"] >= 1
    assert stats["quarantine_active"] >= 1
    qid = stats["quarantine"][0]["id"]

    # First clear increments cleared_count to 1 (not exited yet; needs 2 separate days)
    c1 = client.post(f"/api/neuro/cbm/quarantine/{qid}/resolve", json={"correct": True}).json()
    assert c1["cleared_count"] == 1
    assert c1["exited"] is False


def test_step_microscope_jee_traps():
    from app import neuro
    # Inequality sign-flip trap: 1/x < 1 => 1 < x loses all x < 0
    r_ineq = neuro.verify_step_equivalence("1/x < 1", "1 < x", "x")
    assert r_ineq["status"] == "lost_roots"
    assert r_ineq["glyph"] == "⇐"

    # Rational removable hole trap: (x^2 - 1)/(x - 1) = 2 => x + 1 = 2 adds extraneous x = 1
    r_hole = neuro.verify_step_equivalence("(x^2 - 1)/(x - 1) = 2", "x + 1 = 2", "x")
    assert r_hole["status"] == "extraneous"
    assert r_hole["glyph"] == "⇒"

    # Log domain leak trap: log(x^2) = 0 => 2*log(x) = 0 loses x = -1
    r_log = neuro.verify_step_equivalence("log(x^2) = 0", "2*log(x) = 0", "x")
    assert r_log["status"] == "lost_roots"
    assert r_log["glyph"] == "⇐"

    # Bare expression domain leak: log(x^2) vs 2*log(x)
    r_expr = neuro.verify_step_equivalence("log(x^2)", "2*log(x)", "x")
    assert r_expr["status"] == "domain_mismatch"


def test_agent_manifest_and_selftest():
    from fastapi.testclient import TestClient
    from app.main import app
    client = TestClient(app)

    r_txt = client.get("/llms.txt")
    assert r_txt.status_code == 200
    assert "/api/agent/manifest" in r_txt.text
    assert "window.__MEADOW__" in r_txt.text

    r_man = client.get("/api/agent/manifest")
    assert r_man.status_code == 200
    man = r_man.json()
    assert man["browser_hook"]["global"] == "window.__MEADOW__"
    assert "neuro" in man["browser_hook"]["labs"]
    assert "stepVerifyBtn" in man["selectors"]["workbench"]

    r_self = client.post("/api/selftest")
    assert r_self.status_code == 200
    st = r_self.json()
    assert st["ok"] is True
    assert st["passed"] == st["total"] >= 11
