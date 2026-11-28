"""Background chapter work done by an AGENT rather than the chat model.

Who does what:
- The chat model (warm, streaming, seconds): everything live: teaching turns, grading, quick tags, fixing a
  broken visual, reading the conversation once (ledger backfill), extracting questions page by page.
- An agent (minutes, in the background, with tools): jobs that need reading a whole book, cross-checking and
  verifying: the chapter plan (concept map + the ideas in each concept + what every CTS question needs, read
  against the solutions), tagging a new CTS sheet against the ideas, and answer keys checked with SymPy.
  The agent runs `check.py` on its own output until it passes; the server runs the same checks again before
  saving. If the agent fails, the older chat-model pipeline does the job instead, so a chapter never gets stuck.
"""
from __future__ import annotations

import json
import re
import shutil
import time
from pathlib import Path

from . import agent, checks, curriculum, ledger, sources

HERE = Path(__file__).resolve().parent


def _pages_md(con, doc_id: int) -> str:
    rows = con.execute("SELECT n, clean FROM pages WHERE doc_id=? AND clean IS NOT NULL ORDER BY n", (doc_id,)).fetchall()
    return "\n\n".join(f"=== page {r['n']} ===\n{r['clean']}" for r in rows)


def _questions(con, doc_id: int, only_unanswered: bool = False) -> list[dict]:
    extra = " AND answer IS NULL" if only_unanswered else ""
    return [{"id": r["id"], "label": r["label"], "page": r["page"], "text": r["text"],
             "options": json.loads(r["options"] or "[]")}
            for r in con.execute(f"SELECT * FROM questions WHERE chapter_doc=?{extra} ORDER BY id", (doc_id,))]


def _workspace(doc_id: int, what: str, files: dict[str, str], info: dict) -> Path:
    ws = agent.JOBS / f"build-{doc_id}-{what}"
    shutil.rmtree(ws, ignore_errors=True)
    ws.mkdir(parents=True)
    con = ledger.db()
    sols = [d for d in sources.chapter_docs(con, doc_id, enabled_only=True) if d["kind"] == "solution"]
    files = {**files, "solutions.md": "\n\n".join(f"# {d['name']} (doc_id {d['id']})\n\n" + _pages_md(con, d["id"]) for d in sols)
             or "(no solutions PDF for this chapter)"}
    for name, text in files.items():
        (ws / name).write_text(text)
    shutil.copy(HERE / "checks.py", ws / "check.py")
    (ws / "check_info.json").write_text(json.dumps(info))
    return ws


def _tried(con, doc_id: int, what: str, size: int) -> bool:
    """Was the agent already tried on this exact job (same amount of material)? Then don't spend another run on it."""
    r = con.execute("SELECT pages FROM built WHERE doc_id=? AND what=?", (doc_id, f"agent_{what}")).fetchone()
    return bool(r and r["pages"] >= size)


async def _run(doc_id: int, what: str, task: str, ws: Path, brief: str, model: str, minutes: int) -> dict | None:
    """Run the agent with live progress in a 'build' job row; returns its output JSON if it passes the checks."""
    from . import profile
    brief = profile.adapt(brief, doc_id)
    con = agent.db()
    jid = con.execute("INSERT INTO jobs(doc_id,task,status,steps,ts,kind) VALUES(?,?,?,?,?,?)",
                      (doc_id, task, "running", json.dumps([{"text": "Reading your material", "done": False}]), time.time(),
                       "build")).lastrowid
    con.commit()
    steps = [{"text": "Reading your material", "done": False}]

    def step(line: str) -> None:
        steps[-1]["done"] = True
        steps.append({"text": line, "done": False})
        agent._set(con, jid, steps=json.dumps(steps[-30:]))
    try:
        await agent.run_agent(ws, brief, step, model=model, minutes=minutes)
        out = ws / f"{what}.json"
        data = json.loads(out.read_text()) if out.exists() else None
        problems = ["the agent wrote nothing"] if data is None else _problems(what, data, json.loads((ws / "check_info.json").read_text()))
    except Exception as e:  # bad JSON, crash: the chat pipeline takes over
        data, problems = None, [str(e)[:200]]
    con.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(?,?,?,?)",
                (doc_id, f"agent_{what}", json.loads((ws / "check_info.json").read_text())["size"], time.time()))
    for s in steps:
        s["done"] = True
    if problems:
        agent._set(con, jid, status="failed", steps=json.dumps(steps[-30:]), error="; ".join(problems)[:300], done_ts=time.time())
        print("agent build failed", doc_id, what, problems[:3], flush=True)
        return None
    agent._set(con, jid, status="done", steps=json.dumps(steps[-30:] + [{"text": "Checked and saved", "done": True}]),
               done_ts=time.time())
    return data


def _problems(what: str, data, info: dict) -> list[str]:
    if what == "plan":
        return checks.plan(data, info["pages"], info["qids"])
    if what == "needs":
        return checks.needs(data, info["idea_ids"], info["qids"])
    return checks.keys(data, info["qids"])


# ---------------- the chapter plan: concept map + ideas + question needs ----------------
PLAN_BRIEF = """You are an expert JEE teacher planning how to teach one chapter to one student, working as an agent.

Files in this folder:
- module.md: the coaching module, page by page ("=== page N ==="), {read} of {total} pages read so far. It is long:
  read ALL of it in parts (e.g. 300 lines at a time, or grep for headings first), not just the start.
- cts_questions.json: the student's practice questions ({nq} of them; may be empty).
- solutions.md: the worked solutions to those questions (if any).
- previous_plan.json: the previous plan, if any, with what the student has done with each idea ("todo", "taught",
  "checked" = used it correctly). When a concept or idea is the same, REUSE ITS EXACT NAME: the student's progress
  is matched by name. Never rename or drop an idea marked taught or checked unless the module truly lacks it.

Write plan.json:
{{"concepts": [{{"name": "...", "page_from": 3, "page_to": 5, "prereqs": ["earlier concept names or outside topics"],
   "weight": "high|medium|low (how heavily JEE Main/Advanced tests it)", "traps": ["1-3 classic student mistakes"],
   "ideas": [{{"key": "I1", "name": "max 6 words", "statement": "the idea in one line with $LaTeX$", "page": 4}}]}}],
 "questions": [{{"id": 12, "concept": "exact concept name", "needs": ["I1", "I4"]}}],
 "style": "4-8 bullet lines: this chapter's standard notation in $LaTeX$ (as the module writes it), how final answers
   are written (units, exact vs decimal, sign conventions) and 2-3 notation traps"}}

Rules:
- 6-25 concepts in teaching order, each atomic enough to teach in one sitting, with the module pages that teach it.
- ideas: EVERY definition, formula, property, identity or technique a question could rely on, in teaching order,
  one idea each (a definition and a property that follows from it are separate ideas). Each idea appears ONCE in
  the whole plan, under the concept that first teaches it. Keys I1, I2, ... unique across the plan. Write the
  notation the way the module does, consistently.
- questions: one entry for EVERY id in cts_questions.json. concept = the one it mainly tests. needs = every idea a
  student must already have been taught to solve it, including ideas from earlier concepts (ignore plain
  algebra/arithmetic). Work out the actual solution path (use solutions.md); do not guess from the topic.
- When done, run `{py} check.py plan` and fix every problem it reports until it prints OK.
- Stay inside this folder: never read or write paths outside it. Do not browse the web.
"""


async def plan(doc_id: int) -> bool:
    """Build the chapter plan with an agent. True if it was built, checked and saved."""
    con = ledger.db()
    doc = con.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
    read = con.execute("SELECT COUNT(*) FROM pages WHERE doc_id=? AND clean IS NOT NULL", (doc_id,)).fetchone()[0]
    if not doc or not read or _tried(con, doc_id, "plan", read):
        return False
    qs = _questions(con, doc_id)
    ideas = ledger.all_ideas(doc_id)  # with what the chat teacher has already taught, so those names stay put
    prev = {"concepts": [{"name": c["name"], "ideas": [{"name": i["name"], "student": i["status"]} for i in ideas
                                                       if i["concept"] == c["name"]]}
                         for c in curriculum.concept_map(doc_id)]}
    ws = _workspace(doc_id, "plan", {"module.md": _pages_md(con, doc_id), "cts_questions.json": json.dumps(qs, indent=1),
                                     "previous_plan.json": json.dumps(prev, indent=1)},
                    {"pages": doc["pages"], "qids": [q["id"] for q in qs], "size": read})
    brief = PLAN_BRIEF.format(read=read, total=doc["pages"], nq=len(qs), py=agent.PY)
    data = await _run(doc_id, "plan", f"Planning {doc['chapter']}: concept map, ideas, what each question needs",
                      ws, brief, model="deep", minutes=40)
    if not data:
        return False
    apply_plan(doc_id, data, read)
    return True


def apply_plan(doc_id: int, data: dict, read: int) -> None:
    """Save a checked plan in one go, keeping the student's progress (matched by name)."""
    con = ledger.db()
    old_c = {r["name"].lower(): dict(r) for r in con.execute("SELECT * FROM concepts WHERE doc_id=?", (doc_id,))}
    old_i = {r["name"].lower(): r["status"] for r in con.execute("SELECT name, status FROM ideas WHERE doc_id=?", (doc_id,))}
    now = time.time()
    con.execute("DELETE FROM concepts WHERE doc_id=?", (doc_id,))
    con.execute("DELETE FROM qneeds WHERE idea_id IN (SELECT id FROM ideas WHERE doc_id=?)", (doc_id,))
    con.execute("DELETE FROM ideas WHERE doc_id=?", (doc_id,))
    key_id, names, j = {}, {}, 0
    for i, c in enumerate(data["concepts"]):
        name = c["name"].strip()
        names[name.lower()] = name
        prev = old_c.get(name.lower(), {})
        con.execute("INSERT INTO concepts(doc_id,idx,name,page_from,page_to,prereqs,weight,traps,status,phase,updated) "
                    "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                    (doc_id, i, name, c["page_from"], c["page_to"], json.dumps(c.get("prereqs") or []), c["weight"],
                     json.dumps(c.get("traps") or []), prev.get("status", "new"), prev.get("phase", ""), now))
        for it in c["ideas"]:
            key_id[it["key"]] = con.execute(
                "INSERT INTO ideas(doc_id,concept,idx,name,statement,page,status,ts) VALUES(?,?,?,?,?,?,?,?)",
                (doc_id, name, j, it["name"].strip(), ledger.tex(it["statement"]), it.get("page"),
                 old_i.get(it["name"].strip().lower(), "todo"), now)).lastrowid
            j += 1
    for q in data.get("questions") or []:
        con.execute("UPDATE questions SET concept=? WHERE id=? AND chapter_doc=?", (names[q["concept"].strip().lower()], q["id"], doc_id))
        con.execute("DELETE FROM qneeds WHERE qid=?", (q["id"],))
        for k in set(q["needs"]):
            con.execute("INSERT OR IGNORE INTO qneeds(qid,idea_id) VALUES(?,?)", (q["id"], key_id[k]))
    for what, n in (("map", read), ("ideas", j), ("needs", len(data.get("questions") or []))):
        con.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(?,?,?,?)", (doc_id, what, n, now))
    con.execute("DELETE FROM built WHERE doc_id=? AND what='backfill'", (doc_id,))  # re-read the chat against the new ideas
    con.commit()
    if isinstance(data.get("style"), str) and data["style"].strip():
        from . import style
        style.put(doc_id, data["style"])


# ---------------- a new CTS sheet: what each question needs ----------------
NEEDS_BRIEF = """You are an expert JEE teacher, working as an agent. For every practice question, work out which taught
ideas a student needs to solve it.

Files: ideas.json (every idea in the chapter, with its id), cts_questions.json ({nq} questions), solutions.md (worked
solutions, if any).

Write needs.json: {{"questions": [{{"id": 12, "needs": [3, 7]}}]}} with one entry for EVERY question. needs = the ids of
every idea a student must already have been taught to solve it, including ideas from earlier concepts (ignore plain
algebra/arithmetic). Work out the actual solution path (use solutions.md); do not guess from the topic.
When done, run `{py} check.py needs` and fix every problem until it prints OK.
Stay inside this folder: never read or write paths outside it. Do not browse the web.
"""


async def needs(doc_id: int) -> bool:
    con = ledger.db()
    ideas = [{k: i[k] for k in ("id", "concept", "name", "statement")} for i in ledger.all_ideas(doc_id)]
    qs = _questions(con, doc_id)
    if not ideas or not qs or _tried(con, doc_id, "needs", len(qs)):
        return False
    ws = _workspace(doc_id, "needs", {"ideas.json": json.dumps(ideas, indent=1), "cts_questions.json": json.dumps(qs, indent=1)},
                    {"idea_ids": [i["id"] for i in ideas], "qids": [q["id"] for q in qs], "size": len(qs)})
    data = await _run(doc_id, "needs", "Working out what each practice question needs", ws,
                      NEEDS_BRIEF.format(nq=len(qs), py=agent.PY), model="balanced", minutes=25)
    if not data:
        return False
    for q in data["questions"]:
        con.execute("DELETE FROM qneeds WHERE qid=?", (q["id"],))
        for iid in set(q["needs"]):
            con.execute("INSERT OR IGNORE INTO qneeds(qid,idea_id) VALUES(?,?)", (q["id"], iid))
    con.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(?,?,?,?)", (doc_id, "needs", len(qs), time.time()))
    con.commit()
    return True


# ---------------- answer keys, verified ----------------
KEYS_BRIEF = """You are an expert JEE teacher making answer keys, working as an agent.

Files: questions.json ({nq} questions), solutions.md (the student's solutions PDF, if any).

For each question: find its solution in solutions.md (match the label and wording) and take the answer from there;
only if it is not covered, solve it yourself. For every integer/numeric answer, and for MCQs where a value decides
the option, CHECK it with SymPy: run `{py} -c "..."` (sympy is installed).

Write keys.json: {{"keys": [{{"id": 12, "format": "mcq|integer|numeric", "answer": "B (mcq: option letter(s)) or the value",
"sympy": "the value as a SymPy expression, for integer/numeric", "explain": "2-4 line solution with $LaTeX$",
"source": "solutions|solved"}}]}}. Leave out any question you cannot answer with confidence.
When done, run `{py} check.py keys` and fix every problem until it prints OK.
Stay inside this folder: never read or write paths outside it. Do not browse the web.
"""


async def keys(doc_id: int) -> bool:
    from . import exam, verify
    con = exam.db()
    qs = _questions(con, doc_id, only_unanswered=True)
    if not qs or _tried(con, doc_id, "keys", len(qs)):
        return False
    ws = _workspace(doc_id, "keys", {"questions.json": json.dumps(qs, indent=1)}, {"qids": [q["id"] for q in qs], "size": len(qs)})
    data = await _run(doc_id, "keys", "Making answer keys for your practice questions (checked with SymPy)", ws,
                      KEYS_BRIEF.format(nq=len(qs), py=agent.PY), model="deep", minutes=40)
    if not data:
        return False
    for k in data["keys"]:
        ok = verify.check(k["sympy"], str(k["answer"])) if k["format"] != "mcq" and k.get("sympy") else None
        ans = re.sub(r"[\s,]", "", str(k["answer"])) if k["format"] == "mcq" else str(k["answer"])
        con.execute("UPDATE questions SET answer=?, fmt=?, explain=?, verified=? WHERE id=? AND answer IS NULL",
                    (ans, k["format"], k["explain"], None if ok is None else int(ok), k["id"]))
    con.commit()
    return True


def reset_interrupted() -> None:
    """On server start: an agent that was running when the server stopped is gone (or orphaned): stop any orphan and
    mark its job failed, so the job is simply redone (its `agent_*` mark is only written when a run finishes)."""
    import os
    import subprocess
    if not os.environ.get("JEE_DB"):  # a test copy must never stop the real app's agents
        subprocess.run(["pkill", "-f", "This folder holds study material"], capture_output=True)
    con = agent.db()
    con.execute("UPDATE jobs SET status='failed', error='Interrupted by a restart', done_ts=? WHERE status IN "
                "('running','queued')", (time.time(),))
    con.commit()


def live(doc_id: int) -> dict | None:
    """The running background agent job for this chapter, for the Notebook: what it is doing right now."""
    r = agent.db().execute("SELECT task, steps FROM jobs WHERE doc_id=? AND kind='build' AND status='running' "
                           "AND ts>? ORDER BY id DESC LIMIT 1", (doc_id, time.time() - 3600)).fetchone()
    if not r:
        return None
    steps = json.loads(r["steps"] or "[]")
    return {"task": r["task"], "step": steps[-1]["text"] if steps else ""}
