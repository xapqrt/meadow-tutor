"""Background chapter work done by an agent: the plan (map + ideas + needs), CTS needs, answer keys, and the chat
fallback when the agent fails."""
import asyncio
import json
import subprocess

from app import agent, builders, checks, curriculum, ledger

from conftest import ROOT


def run(c):
    return asyncio.run(c)


def good_plan(ch, first_idea="Alpha definition"):
    return {"concepts": [
        {"name": "Alpha", "page_from": 1, "page_to": 2, "prereqs": [], "weight": "high", "traps": ["sign slip"],
         "ideas": [{"key": "I1", "name": first_idea, "statement": "$nC_r$ counts choices", "page": 1},
                   {"key": "I2", "name": "Alpha rule", "statement": "rule", "page": 2}]},
        {"name": "Beta", "page_from": 3, "page_to": 4, "prereqs": ["Alpha"], "weight": "medium", "traps": [],
         "ideas": [{"key": "I3", "name": "Beta identity", "statement": "identity", "page": 3}]},
        {"name": "Gamma", "page_from": 4, "page_to": 4, "prereqs": [], "weight": "low", "traps": [],
         "ideas": [{"key": "I4", "name": "Gamma trick", "statement": "trick"}]}],
        "questions": [{"id": ch["q1"], "concept": "Alpha", "needs": ["I1"]},
                      {"id": ch["q2"], "concept": "beta", "needs": ["I1", "I3"]}]}


# ---------- the checks the agent runs on its own work ----------
def test_plan_check_accepts_a_good_plan(fresh_chapter):
    ch = fresh_chapter
    assert checks.plan(good_plan(ch), 4, [ch["q1"], ch["q2"]]) == []


def test_plan_check_catches_every_kind_of_mistake(fresh_chapter):
    ch = fresh_chapter
    p = good_plan(ch)
    p["concepts"][0]["page_to"] = 99                       # beyond the module
    p["concepts"][1]["ideas"][0]["key"] = "I1"             # duplicate key
    p["concepts"][2]["weight"] = "huge"
    p["questions"][1]["needs"] = ["I9"]                    # unknown idea
    p["questions"].pop(0)                                  # a question left out
    bad = "\n".join(checks.plan(p, 4, [ch["q1"], ch["q2"]]))
    for s in ("page_to", "used twice", "weight", "unknown idea key I9", "missing"):
        assert s in bad, s
    assert checks.plan({"concepts": []}, 4, []) != []
    assert checks.plan("junk", 4, []) != []


def test_check_script_runs_in_the_agents_folder(tmp_path, fresh_chapter):
    """The agent runs `python check.py plan` itself: it must work standalone and say what is wrong."""
    ch = fresh_chapter
    (tmp_path / "check.py").write_text((ROOT / "backend/app/checks.py").read_text())
    (tmp_path / "check_info.json").write_text(json.dumps({"pages": 4, "qids": [ch["q1"], ch["q2"]], "size": 4}))
    py = str(agent.PY)
    r = subprocess.run([py, "check.py", "plan"], cwd=tmp_path, capture_output=True, text=True)
    assert r.returncode == 1 and "does not exist" in r.stderr
    (tmp_path / "plan.json").write_text("{not json")
    r = subprocess.run([py, "check.py", "plan"], cwd=tmp_path, capture_output=True, text=True)
    assert r.returncode == 1 and "not valid JSON" in r.stderr
    (tmp_path / "plan.json").write_text(json.dumps(good_plan(ch)))
    r = subprocess.run([py, "check.py", "plan"], cwd=tmp_path, capture_output=True, text=True)
    assert r.returncode == 0 and r.stdout.strip() == "OK"


def test_keys_check():
    assert checks.keys({"keys": [{"id": 1, "format": "mcq", "answer": "B", "explain": "x", "source": "solutions"}]}, [1]) == []
    bad = "\n".join(checks.keys({"keys": [{"id": 1, "format": "mcq", "answer": "7", "explain": "", "source": "?"},
                                          {"id": 5, "format": "integer", "answer": "3"}]}, [1]))
    for s in ("option letter", "explain", "source", "unknown question id: 5"):
        assert s in bad, s


# ---------- the chapter plan ----------
def test_agent_plan_is_checked_saved_and_keeps_progress(fake_llm, db, fresh_chapter):
    ch = fresh_chapter
    db.execute("INSERT INTO ideas(doc_id,concept,idx,name,statement,status) VALUES(?,?,?,?,?,?)",
               (ch["mod"], "Alpha", 0, "Alpha definition", "old", "checked"))
    db.execute("UPDATE concepts SET status='learning', phase='formal' WHERE doc_id=? AND name='Alpha'", (ch["mod"],))
    db.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(?,?,?,0)", (ch["mod"], "backfill", 1))
    db.commit()
    fake_llm.agent_out = {"plan.json": good_plan(ch)}
    assert run(builders.plan(ch["mod"])) is True

    ws, brief = fake_llm.agent_runs[0]
    assert (ws / "check.py").exists() and (ws / "module.md").read_text().count("=== page") == 4
    assert json.loads((ws / "cts_questions.json").read_text())[0]["id"] == ch["q1"]
    prev = json.loads((ws / "previous_plan.json").read_text())       # the agent sees what the chat already taught
    assert {"name": "Alpha definition", "student": "checked"} in prev["concepts"][0]["ideas"]
    assert "check.py plan" in brief and str(agent.PY) in brief

    cmap = curriculum.concept_map(ch["mod"])
    assert [c["name"] for c in cmap] == ["Alpha", "Beta", "Gamma"]
    assert cmap[0]["status"] == "learning" and cmap[0]["phase"] == "formal"
    ideas = {i["name"]: i for i in ledger.all_ideas(ch["mod"])}
    assert ideas["Alpha definition"]["status"] == "checked"            # progress kept by name
    assert ideas["Alpha definition"]["statement"] == "${}^{n}C_r$ counts choices"  # notation cleaned
    assert ideas["Beta identity"]["status"] == "todo"
    assert ledger.missing_for(ch["q1"]) == []                            # needs only a learned idea: READY
    assert [m["name"] for m in ledger.missing_for(ch["q2"])] == ["Beta identity"]
    assert curriculum.question(ch["q2"])["concept"] == "Beta"            # case-insensitive name -> exact name
    built = {r["what"] for r in db.execute("SELECT what FROM built WHERE doc_id=?", (ch["mod"],))}
    assert {"map", "ideas", "needs", "agent_plan"} <= built and "backfill" not in built  # chat re-checked later
    assert ledger.needs_build(ch["mod"])                                 # -> the chat backfill runs next

    job = db.execute("SELECT * FROM jobs WHERE doc_id=? ORDER BY id DESC", (ch["mod"],)).fetchone()
    assert job["kind"] == "build" and job["status"] == "done"
    assert agent.jobs(ch["mod"]) == []                                   # builds never show up as chat jobs


def test_bad_agent_plan_changes_nothing_and_chat_takes_over(fake_llm, db, fresh_chapter):
    ch = fresh_chapter
    p = good_plan(ch)
    p["questions"] = p["questions"][:1]  # forgot a question: fails the server-side check
    fake_llm.agent_out = {"plan.json": p}
    fake_llm.json = [{"concepts": [{"name": "Chat concept", "page_from": 1, "page_to": 4}]}]  # the chat map
    run(curriculum.plan_chapter(ch["mod"]))
    job = db.execute("SELECT * FROM jobs WHERE doc_id=? ORDER BY id DESC", (ch["mod"],)).fetchone()
    assert job["status"] == "failed" and "missing" in job["error"]
    assert [c["name"] for c in curriculum.concept_map(ch["mod"])] == ["Chat concept"]  # fallback ran
    assert ledger.needs_build(ch["mod"])  # and the chat-built ledger follows


def test_agent_writing_nothing_falls_back(fake_llm, db, fresh_chapter):
    ch = fresh_chapter
    fake_llm.json = [{"concepts": [{"name": "From chat", "page_from": 1, "page_to": 2}]}]
    run(curriculum.plan_chapter(ch["mod"]))
    assert [c["name"] for c in curriculum.concept_map(ch["mod"])] == ["From chat"]


def test_agent_is_not_rerun_on_the_same_material(fake_llm, fresh_chapter):
    ch = fresh_chapter
    run(builders.plan(ch["mod"]))          # fails (writes nothing)
    assert run(builders.plan(ch["mod"])) is False
    assert len(fake_llm.agent_runs) == 1   # no second expensive run until more pages are read


# ---------- a new CTS sheet ----------
def ideas_for(db, ch):
    a = db.execute("INSERT INTO ideas(doc_id,concept,idx,name,statement) VALUES(?,?,0,'A1','a')", (ch["mod"], "Alpha")).lastrowid
    b = db.execute("INSERT INTO ideas(doc_id,concept,idx,name,statement) VALUES(?,?,1,'B1','b')", (ch["mod"], "Beta")).lastrowid
    db.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(?,?,?,0)", (ch["mod"], "ideas", 2))
    db.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(?,?,?,0)", (ch["mod"], "backfill", 1))
    db.commit()
    return a, b


def test_agent_tags_question_needs(fake_llm, db, fresh_chapter):
    ch = fresh_chapter
    a, b = ideas_for(db, ch)
    fake_llm.agent_out = {"needs.json": {"questions": [{"id": ch["q1"], "needs": [a]}, {"id": ch["q2"], "needs": [a, b]}]}}
    run(ledger.build_all(ch["mod"]))
    assert ledger.missing_for(ch["q1"]) == [{"id": a, "name": "A1", "concept": "Alpha"}]
    assert {m["id"] for m in ledger.missing_for(ch["q2"])} == {a, b}
    assert not ledger.needs_build(ch["mod"])


def test_needs_fallback_to_chat(fake_llm, db, fresh_chapter):
    ch = fresh_chapter
    a, b = ideas_for(db, ch)
    fake_llm.agent_out = {"needs.json": {"questions": [{"id": ch["q1"], "needs": [99999]}]}}  # invalid
    fake_llm.json = [{"needs": [{"id": ch["q1"], "ideas": [a]}, {"id": ch["q2"], "ideas": [b]}]}]
    run(ledger.build_all(ch["mod"]))
    assert [m["id"] for m in ledger.missing_for(ch["q2"])] == [b]


# ---------- answer keys ----------
def test_agent_answer_keys_are_saved_and_rechecked(fake_llm, db, fresh_chapter):
    from app import exam
    ch = fresh_chapter
    exam.db()
    fake_llm.agent_out = {"keys.json": {"keys": [
        {"id": ch["q1"], "format": "integer", "answer": "6", "sympy": "binomial(4,2)", "explain": "4C2", "source": "solved"},
        {"id": ch["q2"], "format": "mcq", "answer": "B", "explain": "x", "source": "solutions"}]}}
    assert run(builders.keys(ch["mod"])) is True
    q1, q2 = curriculum.question(ch["q1"]), curriculum.question(ch["q2"])
    assert q1["answer"] == "6" and q1["verified"] == 1      # SymPy re-checked on the server too
    assert q2["answer"] == "B" and q2["fmt"] == "mcq"
    assert "SymPy" in fake_llm.agent_runs[0][1]


def test_live_agent_shows_in_the_map(fake_llm, db, fresh_chapter):
    from fastapi.testclient import TestClient
    from app.main import app
    ch = fresh_chapter
    con = agent.db()
    con.execute("INSERT INTO jobs(doc_id,task,status,steps,ts,kind) VALUES(?,?,?,?,strftime('%s','now'),'build')",
                       (ch["mod"], "Planning", "running", json.dumps([{"text": "Reading module.md", "done": False}])))
    con.commit()
    r = TestClient(app).get(f"/api/doc/{ch['mod']}/map").json()
    assert r["agent"] == {"task": "Planning", "step": "Reading module.md"}


def test_a_stuck_agent_is_killed_with_everything_it_started(tmp_path, monkeypatch):
    """Regression: a hung command the agent started kept the output pipe open, so the job never ended."""
    import time
    from app import llm
    fake = tmp_path / "fake-agy"
    fake.write_text("#!/bin/sh\nsleep 1000 &\necho $! > " + str(tmp_path / "child.pid") + "\nsleep 1000\n")
    fake.chmod(0o755)
    monkeypatch.setattr(llm, "AGY", str(fake))
    ws = tmp_path / "ws"
    ws.mkdir()
    t = time.time()
    asyncio.run(agent.__dict__["run_agent"](ws, "x", lambda s: None, minutes=0.03))
    assert time.time() - t < 15
    child = int((tmp_path / "child.pid").read_text())
    time.sleep(0.2)
    alive = subprocess.run(["ps", "-o", "stat=", "-p", str(child)], capture_output=True, text=True).stdout.strip()
    assert alive in ("", "Z") or alive.startswith("Z")  # gone (or a zombie awaiting reaping)


def test_restart_marks_interrupted_jobs_and_spares_real_agents(db, fresh_chapter, monkeypatch):
    import subprocess as sp
    calls = []
    monkeypatch.setattr(sp, "run", lambda *a, **k: calls.append(a))
    con = agent.db()
    jid = con.execute("INSERT INTO jobs(doc_id,task,status,steps,ts,kind) VALUES(?,?,?,?,0,'build')",
                      (fresh_chapter["mod"], "Planning", "running", "[]")).lastrowid
    con.commit()
    builders.reset_interrupted()
    assert agent.job(jid)["status"] == "failed"
    assert calls == []  # JEE_DB is set in tests: never pkill the real app's agents
