"""Tests for per-chapter Sanity drills, Ghost derivations, and no-CTS Radar/Triage fallback."""
from __future__ import annotations

import asyncio
import os

import pytest
from fastapi.testclient import TestClient

from app import accuracy, curriculum, main, radar, tutor


@pytest.fixture
def client(fake_llm):
    return TestClient(main.app)


def _make_chem_chapter(db, with_cts: bool = False):
    chap = f"Chem Eq {os.urandom(4).hex()}"
    mod = db.execute(
        "INSERT INTO documents(sha,name,path,kind,subject,chapter,pages,enabled) VALUES(?,?,?,?,?,?,?,1)",
        (os.urandom(8).hex(), "chem_eq_mod.pdf", "/nonexistent.pdf", "module", "Chemistry", chap, 2),
    ).lastrowid
    sol = db.execute(
        "INSERT INTO documents(sha,name,path,kind,subject,chapter,pages,enabled) VALUES(?,?,?,?,?,?,?,1)",
        (os.urandom(8).hex(), "chem_eq_wb_sol.pdf", "/nonexistent.pdf", "solution", "Chemistry", chap, 2),
    ).lastrowid
    cts = None
    if with_cts:
        cts = db.execute(
            "INSERT INTO documents(sha,name,path,kind,subject,chapter,pages,enabled) VALUES(?,?,?,?,?,?,?,1)",
            (os.urandom(8).hex(), "chem_eq_cts.pdf", "/nonexistent.pdf", "cts", "Chemistry", chap, 1),
        ).lastrowid
        db.execute(
            "INSERT INTO pages(doc_id,n,text,clean) VALUES(?,1,'Q1 Kp=Kc','Q1 For N2+3H2=2NH3 relate Kp and Kc')",
            (cts,),
        )
    db.execute(
        "INSERT INTO pages(doc_id,n,text,clean) VALUES(?,1,'Kp Kc','Relation between Kp and Kc: Kp = Kc (RT)^dn. Illustration - 1: Find Kp.')",
        (mod,),
    )
    db.execute(
        "INSERT INTO pages(doc_id,n,text,clean) VALUES(?,2,'Le Chatelier','Pure theory about dynamic equilibrium and temperature shift.')",
        (mod,),
    )
    db.execute(
        "INSERT INTO pages(doc_id,n,text,clean) VALUES(?,1,'Q1','Q1. Calculate Kc for 3A + 4B <=> 2C + 3D. Solution: Kc = 1/16.')",
        (sol,),
    )
    db.execute(
        "INSERT INTO pages(doc_id,n,text,clean) VALUES(?,2,'Q2','Q2. Find alpha if vapour density drops. Solution: alpha = 0.4.')",
        (sol,),
    )
    db.execute(
        "INSERT INTO concepts(doc_id,idx,name,page_from,page_to,prereqs,weight,traps) VALUES(?,0,'Kp and Kc',1,1,'[]','high','[\"Sign of dn\"]')",
        (mod,),
    )
    db.execute("INSERT INTO built(doc_id,what,pages,ts) VALUES(?,'map',2,0)", (mod,))
    db.commit()
    return {"mod": mod, "sol": sol, "cts": cts, "chapter": chap}


def _sample_sanity_payload():
    return {
        "drills": [
            {
                "id": f"eq-sanity-{i}",
                "topic": "Kp and Kc",
                "prompt": f"Drill {i}: Which relation survives dn=0 -> Kp=Kc?",
                "check_kind": "limit",
                "options": ["Kc*(RT)^dn", "Kc/(RT)^dn", "Kc + RT*dn", "Kc*(RT)^2"],
                "correct_index": 0,
                "eliminations": ["dn=0 gives Kp=Kc.", "Wrong sign of dn.", "Bad units.", "Fails at dn=0."],
                "invariant": "dn=0 limit",
            }
            for i in range(1, 6)
        ]
    }


def _sample_ghost_payload():
    return {
        "derivations": [
            {
                "id": "gd-kp-kc-test",
                "title": "Relating Kp and Kc for ideal gas equilibrium",
                "steps": [
                    {"idx": 0, "label": "Ideal gas law", "tex": r"P_i = c_i RT", "answer": "c_i*R*T", "pivot": False, "hint": "Use PV=nRT."},
                    {"idx": 1, "label": "Substitute into Kp (PIVOT)", "tex": r"K_p = K_c (RT)^{\Delta n}", "answer": "Kc*(RT)^dn", "pivot": True, "hint": "Collect powers of RT."},
                    {"idx": 2, "label": "Special case dn = 0", "tex": r"K_p = K_c", "answer": "Kp = Kc", "pivot": False, "hint": "Set exponent to zero."},
                ],
            },
            {
                "id": "gd-gibbs-k-test",
                "title": "Gibbs energy and equilibrium constant",
                "steps": [
                    {"idx": 0, "label": "Standard relation", "tex": r"\Delta G^\circ = -RT \ln K", "answer": "-R*T*ln(K)", "pivot": False, "hint": "At Q=K, dG=0."},
                    {"idx": 1, "label": "Solve for K (PIVOT)", "tex": r"K = e^{-\Delta G^\circ / RT}", "answer": "exp(-dG/(R*T))", "pivot": True, "hint": "Exponentiate both sides."},
                    {"idx": 2, "label": "Van't Hoff slope", "tex": r"-\frac{\Delta H^\circ}{R}", "answer": "-dH/R", "pivot": False, "hint": "Coefficient of 1/T."},
                ],
            },
        ]
    }


def test_chapter_sanity_drills_shape_cache_and_refresh(client, db, fake_llm):
    ch = _make_chem_chapter(db)
    fake_llm.json = [_sample_sanity_payload()]

    r1 = client.get(f"/api/doc/{ch['mod']}/sanity-drills")
    assert r1.status_code == 200
    drills = r1.json()
    assert len(drills) == 5
    required_keys = {"id", "topic", "prompt", "check_kind", "options", "correct_index", "eliminations", "invariant"}
    for d in drills:
        assert required_keys.issubset(d.keys())
        assert len(d["options"]) == 4
        assert len(d["eliminations"]) == 4
        assert 0 <= d["correct_index"] < 4
    assert len(fake_llm.prompts) == 1
    assert "Chemistry" in fake_llm.prompts[0] and "Kp and Kc" in fake_llm.prompts[0]

    # Second call hits SQLite cache — no LLM call
    r2 = client.get(f"/api/doc/{ch['mod']}/sanity-drills")
    assert r2.status_code == 200
    assert r2.json() == drills
    assert len(fake_llm.prompts) == 1

    # refresh=1 forces regeneration
    refreshed = _sample_sanity_payload()
    refreshed["drills"][0]["topic"] = "Refreshed Kp"
    fake_llm.json = [refreshed]
    r3 = client.get(f"/api/doc/{ch['mod']}/sanity-drills?refresh=1")
    assert r3.status_code == 200
    assert r3.json()[0]["topic"] == "Refreshed Kp"
    assert len(fake_llm.prompts) == 2


def test_chapter_sanity_drills_fallback_not_cached(client, db, fake_llm):
    ch = _make_chem_chapter(db)
    fake_llm.json = []  # triggers llm.LLMError

    r1 = client.get(f"/api/doc/{ch['mod']}/sanity-drills")
    assert r1.status_code == 200
    assert r1.json()[0]["id"] == accuracy.SANITY_DRILLS[0]["id"]
    assert db.execute("SELECT 1 FROM chapter_labs WHERE doc_id=? AND kind='sanity'", (ch["mod"],)).fetchone() is None

    # Next call retries LLM once available
    fake_llm.json = [_sample_sanity_payload()]
    r2 = client.get(f"/api/doc/{ch['mod']}/sanity-drills")
    assert r2.status_code == 200
    assert r2.json()[0]["id"] == "eq-sanity-1"


def test_chapter_ghost_derivations_cache_rotate_and_check(client, db, fake_llm):
    ch = _make_chem_chapter(db)
    fake_llm.json = [_sample_ghost_payload()]

    g0 = client.get(f"/api/doc/{ch['mod']}/ghost-step?fade=1&variant=0")
    assert g0.status_code == 200
    d0 = g0.json()
    assert d0["id"] == "gd-kp-kc-test"
    assert d0["source"] == "chapter"
    assert d0["variant_count"] == 2
    assert sum(1 for s in d0["steps"] if s["blank"]) == 1
    assert {"idx", "label", "tex", "blank", "pivot", "hint"}.issubset(d0["steps"][1].keys())
    assert len(fake_llm.prompts) == 1

    # Variant 1 hits cache without second LLM call
    g1 = client.get(f"/api/doc/{ch['mod']}/ghost-step?fade=2&variant=1")
    assert g1.status_code == 200
    d1 = g1.json()
    assert d1["id"] == "gd-gibbs-k-test"
    assert sum(1 for s in d1["steps"] if s["blank"]) == 2
    assert len(fake_llm.prompts) == 1

    # Answer checking works for generated derivation IDs (exact & equivalent forms)
    for ans in ("Kc*(RT)^dn", "Kc * (R*T)**dn", "Kc*(RT)^Δn"):
        chk = client.post(
            f"/api/doc/{ch['mod']}/ghost-step/check",
            json={"deriv_id": "gd-kp-kc-test", "step_idx": 1, "answer": ans},
        )
        assert chk.status_code == 200
        assert chk.json()["correct"] is True, f"Expected {ans!r} to be accepted"

    wrong = client.post(
        f"/api/doc/{ch['mod']}/ghost-step/check",
        json={"deriv_id": "gd-kp-kc-test", "step_idx": 1, "answer": "wrong_expr"},
    )
    assert wrong.status_code == 200
    assert wrong.json()["correct"] is False


def test_chapter_ghost_fallback_when_llm_fails(client, db, fake_llm):
    ch = _make_chem_chapter(db)
    fake_llm.json = []  # triggers llm.LLMError

    r = client.get(f"/api/doc/{ch['mod']}/ghost-step?fade=1")
    assert r.status_code == 200
    assert r.json()["source"] == "builtin"
    assert db.execute("SELECT 1 FROM chapter_labs WHERE doc_id=? AND kind='ghost'", (ch["mod"],)).fetchone() is None


def test_no_cts_chapter_bank_fallback_and_radar_triage(db, fake_llm, monkeypatch):
    ch = _make_chem_chapter(db, with_cts=False)

    # Empty state shows friendly message
    empty_radar = asyncio.run(radar.next_round(ch["mod"], use_llm=False))
    assert empty_radar["empty"] is True
    assert "workbook" in empty_radar["message"].lower()
    empty_triage = accuracy.triage_sprint(ch["mod"], limit=4)
    assert empty_triage["items"] == []
    assert "workbook" in empty_triage["message"].lower()

    # Check ensure_built schedules solution + module bank jobs when chapter has no CTS doc
    scheduled = []

    class _ImmediateThread:
        def __init__(self, target, daemon=True):
            self.target = target

        def start(self):
            scheduled.append(self.target)

    monkeypatch.setattr(curriculum, "ensure_built", curriculum.ensure_built.__wrapped__ if hasattr(curriculum.ensure_built, "__wrapped__") else _orig_ensure_built)
    monkeypatch.setattr(curriculum.threading, "Thread", _ImmediateThread)
    monkeypatch.setattr(tutor, "ocr_progress", lambda did: {"total": 2, "done": 2, "running": False, "upgrade": 0, "choice": None})
    # Reset fake_llm bank payloads for sol (1 chunk) and mod (1 chunk containing only page 1 with 'Illustration')
    fake_llm.json = [
        {"questions": [
            {"page": 1, "label": "Q1", "text": "Calculate Kc for $3A + 4B \\rightleftharpoons 2C + 3D$.", "options": [], "concept": "Kp and Kc", "difficulty": 2},
            {"page": 2, "label": "Q2", "text": "Find degree of dissociation $\\alpha$ if vapour density drops.", "options": [], "concept": "Kp and Kc", "difficulty": 2},
        ]},
        {"questions": [
            {"page": 1, "label": "Ill-1", "text": "Find $K_p$ given $K_c$ and $\\Delta n = 1$.", "options": [], "concept": "Kp and Kc", "difficulty": 1},
        ]},
    ]
    started = curriculum.ensure_built(ch["mod"])
    assert "bank" in started
    assert len(scheduled) == 2  # solution doc + module doc
    for fn in scheduled:
        fn()

    assert any("workbook / solutions" in p.lower() for p in fake_llm.prompts)
    assert any("illustration / example" in p.lower() for p in fake_llm.prompts)
    # Module page 2 has no Illustration/Example marker, so it must be excluded from the module bank prompt
    mod_prompt = next(p for p in fake_llm.prompts if "illustration / example" in p.lower())
    assert "Pure theory about dynamic equilibrium" not in mod_prompt

    # Radar & Triage now work off the populated questions table
    rnd = asyncio.run(radar.next_round(ch["mod"], use_llm=False))
    assert rnd["empty"] is False
    assert rnd["q_id"] > 0

    triage = accuracy.triage_sprint(ch["mod"], limit=4)
    assert len(triage["items"]) == 3


# Capture real ensure_built before fake_llm monkeypatches it
_orig_ensure_built = curriculum.ensure_built
