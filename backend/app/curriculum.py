"""The teacher's knowledge of the chapter: a concept map of the module and a bank of the student's CTS questions.

Both are built once in the background from the OCR'd pages and then read every turn, so the teacher plans
across the whole chapter and can put a real CTS question on screen instantly.
"""
from __future__ import annotations

import asyncio
import json
import threading
import re
import time

from . import library, llm, sources, tutor

SCHEMA = """
CREATE TABLE IF NOT EXISTS concepts(id INTEGER PRIMARY KEY, doc_id INTEGER, idx INTEGER, name TEXT,
  page_from INTEGER, page_to INTEGER, prereqs TEXT, weight TEXT, traps TEXT,
  status TEXT DEFAULT 'new', phase TEXT DEFAULT '', updated REAL);
CREATE TABLE IF NOT EXISTS questions(id INTEGER PRIMARY KEY, doc_id INTEGER, chapter_doc INTEGER, page INTEGER,
  label TEXT, text TEXT, options TEXT, concept TEXT, difficulty INTEGER, used INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS built(doc_id INTEGER, what TEXT, pages INTEGER, ts REAL, PRIMARY KEY(doc_id, what));
CREATE TABLE IF NOT EXISTS evidence(doc_id INTEGER, concept TEXT, streak INTEGER DEFAULT 0, right INTEGER DEFAULT 0,
  wrong INTEGER DEFAULT 0, cts_right INTEGER DEFAULT 0, PRIMARY KEY(doc_id, concept));
CREATE TABLE IF NOT EXISTS misconceptions(id INTEGER PRIMARY KEY, doc_id INTEGER, name TEXT, evidence TEXT,
  count INTEGER DEFAULT 1, resolved INTEGER DEFAULT 0, ts REAL, UNIQUE(doc_id, name));
CREATE TABLE IF NOT EXISTS build_fail(doc_id INTEGER, what TEXT, error TEXT, ts REAL, PRIMARY KEY(doc_id, what));
"""
PHASES = ["intuition", "formal", "worked example", "guided practice", "independent practice", "exam level"]
_building: set[tuple[int, str]] = set()


def _init_curriculum(con):
    con.executescript(SCHEMA)
    con.executescript("""
        CREATE INDEX IF NOT EXISTS idx_concepts_doc_idx ON concepts(doc_id, idx);
        CREATE INDEX IF NOT EXISTS idx_questions_chap_concept ON questions(chapter_doc, concept);
    """)


def db():
    return library.db_init("curriculum", _init_curriculum, sources.db)


# ---------------- concept map ----------------
MAP_SCHEMA = {"type": "object", "properties": {"concepts": {"type": "array", "items": {"type": "object", "properties": {
    "name": {"type": "string"}, "page_from": {"type": "integer"}, "page_to": {"type": "integer"},
    "prereqs": {"type": "array", "items": {"type": "string"}},
    "weight": {"type": "string", "enum": ["high", "medium", "low"]},
    "traps": {"type": "array", "items": {"type": "string"}}},
    "required": ["name", "page_from", "page_to"]}}}, "required": ["concepts"]}


async def build_map(doc_id: int) -> None:
    con = db()
    doc = con.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
    rows = con.execute("SELECT n, clean FROM pages WHERE doc_id=? AND clean IS NOT NULL ORDER BY n", (doc_id,)).fetchall()
    if not rows:
        return
    # page tops carry the headings; enough to outline even a 400-page module
    per = max(220, min(900, 40000 // len(rows)))
    outline = "\n".join("[p" + str(r["n"]) + "] " + re.sub(r"\s+", " ", r["clean"])[:per] for r in rows)
    prompt = (f"Here are the pages of a JEE coaching module on {doc['subject']} / {doc['chapter']} "
              f"({len(rows)} of {doc['pages']} pages read). Build the chapter's concept map: 6-25 teachable concepts in "
              "teaching order, each with the module page range that teaches it, prerequisites (earlier concept names "
              "or outside topics), how heavily JEE Main/Advanced tests it (weight), and 1-3 classic traps students "
              "fall into. Concepts should be atomic enough to teach in one sitting.\n\n" + outline)
    data = await llm.ask(prompt, schema=MAP_SCHEMA, model="fast", timeout=420)
    if not data.get("concepts"):  # keyless mock or a dead model: never mark the map built on nothing
        raise RuntimeError("map came back empty - no working model?")
    old = {r["name"]: dict(r) for r in con.execute("SELECT * FROM concepts WHERE doc_id=?", (doc_id,))}
    con.execute("DELETE FROM concepts WHERE doc_id=?", (doc_id,))
    for i, c in enumerate(data.get("concepts", [])):
        prev = old.get(c["name"], {})
        con.execute("INSERT INTO concepts(doc_id,idx,name,page_from,page_to,prereqs,weight,traps,status,phase,updated) "
                    "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                    (doc_id, i, c["name"], c["page_from"], c["page_to"], json.dumps(c.get("prereqs") or []),
                     c.get("weight") or "medium", json.dumps(c.get("traps") or []),
                     prev.get("status", "new"), prev.get("phase", ""), time.time()))
    con.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(?,?,?,?)", (doc_id, "map", len(rows), time.time()))
    # the teaching ledger is built on this map: rebuild it too (what was already learned is kept, matched by name,
    # and the history check runs again so nothing taught is forgotten)
    con.execute("DELETE FROM built WHERE doc_id=? AND what IN ('ideas','needs','backfill')", (doc_id,))
    con.commit()
    await retag_bank(doc_id)


TAG_SCHEMA = {"type": "object", "properties": {"tags": {"type": "array", "items": {"type": "object", "properties": {
    "id": {"type": "integer"}, "concept": {"type": "string"}}, "required": ["id", "concept"]}}}, "required": ["tags"]}


async def retag_bank(chapter_doc: int) -> None:
    """Re-label every CTS question with a concept from the (new) chapter map."""
    con = db()
    names = [r["name"] for r in con.execute("SELECT name FROM concepts WHERE doc_id=? ORDER BY idx", (chapter_doc,))]
    qs = con.execute("SELECT id, text FROM questions WHERE chapter_doc=?", (chapter_doc,)).fetchall()
    if not names or not qs:
        return
    for i in range(0, len(qs), 60):
        part = qs[i:i + 60]
        prompt = ("Assign each question to the ONE concept it mainly tests, using exactly these concept names: "
                  + "; ".join(names) + "\n\n" + "\n".join(f"id {q['id']}: {q['text'][:160]}" for q in part))
        try:
            data = await llm.ask(prompt, schema=TAG_SCHEMA, model="fast", timeout=300)
        except llm.LLMError:
            continue
        valid = {n.lower(): n for n in names}
        for t in data.get("tags", []):
            n = valid.get(str(t.get("concept", "")).lower())
            if n:
                con.execute("UPDATE questions SET concept=? WHERE id=? AND chapter_doc=?", (n, t["id"], chapter_doc))
        con.commit()


def concept_map(doc_id: int) -> list[dict]:
    con = db()
    out = []
    for r in con.execute("SELECT * FROM concepts WHERE doc_id=? ORDER BY idx", (doc_id,)):
        sk = con.execute("SELECT p FROM skills WHERE doc_id=? AND concept=?", (doc_id, r["name"])).fetchone()
        out.append({**dict(r), "prereqs": json.loads(r["prereqs"] or "[]"), "traps": json.loads(r["traps"] or "[]"),
                    "mastery": sk["p"] if sk else None,
                    "questions": con.execute("SELECT COUNT(*) FROM questions WHERE chapter_doc=? AND concept=?",
                                             (doc_id, r["name"])).fetchone()[0]})
    return out


def set_concept(doc_id: int, name: str, status: str | None, phase: str | None) -> None:
    con = db()
    r = con.execute("SELECT id FROM concepts WHERE doc_id=? AND lower(name)=lower(?)", (doc_id, name)).fetchone()
    if not r:
        return
    if status in ("new", "learning", "practising", "mastered"):
        con.execute("UPDATE concepts SET status=?, updated=? WHERE id=?", (status, time.time(), r["id"]))
    if phase in PHASES:
        con.execute("UPDATE concepts SET phase=?, updated=? WHERE id=?", (phase, time.time(), r["id"]))
    con.commit()


# ---------------- CTS question bank ----------------
Q_SCHEMA = {"type": "object", "properties": {"questions": {"type": "array", "items": {"type": "object", "properties": {
    "page": {"type": "integer"}, "label": {"type": "string"}, "text": {"type": "string"},
    "options": {"type": "array", "items": {"type": "string"}},
    "concept": {"type": "string"}, "difficulty": {"type": "integer"}},
    "required": ["page", "label", "text", "concept", "difficulty"]}}}, "required": ["questions"]}


_EXAMPLE_PAGE_RE = re.compile(
    r"\b(illustration|example|try yourself|in-chapter|check point|exercise|practice)\b",
    re.IGNORECASE,
)


async def build_bank(cts_doc: int, chapter_doc: int, source_kind: str | None = None) -> None:
    con = db()
    if source_kind is None:
        drow = con.execute("SELECT kind FROM documents WHERE id=?", (cts_doc,)).fetchone()
        source_kind = drow["kind"] if drow and drow["kind"] else "cts"
    names = [c["name"] for c in concept_map(chapter_doc)] or ["(no map yet)"]
    rows = con.execute("SELECT n, COALESCE(clean, text) AS clean FROM pages WHERE doc_id=? AND COALESCE(clean, text) IS NOT NULL ORDER BY n", (cts_doc,)).fetchall()
    if source_kind == "module":
        rows = [r for r in rows if _EXAMPLE_PAGE_RE.search(r["clean"] or "")]
    con.execute("DELETE FROM questions WHERE doc_id=?", (cts_doc,))
    con.execute("DELETE FROM built WHERE doc_id=? AND what='needs'", (chapter_doc,))  # question ids change: re-tag
    con.commit()  # never hold a write lock across a model call
    for i in range(0, len(rows), 6):  # small chunks keep extraction accurate
        chunk = "\n\n".join(f"[page {r['n']}]\n{r['clean']}" for r in rows[i:i + 6])
        if source_kind == "solution":
            lead = (
                "Extract standalone practice questions from these workbook / solutions PDF pages. "
                "Some entries have a question followed by its solution; omit the solution from `text` so the student can solve it fresh. "
                "Skip bare answer-only lines with no usable problem statement; if a solution clearly contains the full problem setup/data, "
                "write a clean question statement for it. "
            )
        elif source_kind == "module":
            lead = (
                "Extract ONLY the worked Illustration / Example / In-chapter / Exercise questions from these module pages "
                "(do NOT invent questions from theory paragraphs). Omit the worked solution from `text`. "
            )
        else:
            lead = "Extract EVERY question from these practice-sheet pages. "
        prompt = (lead + "For each: the page it is on, its label "
                  "(e.g. 'Q7' or '12'), the full question text with $LaTeX$, options if MCQ, difficulty 1 (direct) "
                  "2 (two-step) 3 (JEE Advanced level), and which concept it tests, chosen from this list: "
                  + "; ".join(names) + "\n\n" + chunk)
        try:
            data = await llm.ask(prompt, schema=Q_SCHEMA, model="fast", timeout=420)
        except llm.LLMError:
            continue
        for q in data.get("questions", []):
            con.execute("INSERT INTO questions(doc_id,chapter_doc,page,label,text,options,concept,difficulty) "
                        "VALUES(?,?,?,?,?,?,?,?)", (cts_doc, chapter_doc, q["page"], q["label"], q["text"],
                                                    json.dumps(q.get("options") or []), q["concept"], q.get("difficulty") or 2))
        con.commit()
    con.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(?,?,?,?)", (cts_doc, "bank", len(rows), time.time()))
    con.commit()


def questions_for(doc_id: int, concept: str | None, k: int = 6) -> list[dict]:
    con = db()
    rows = con.execute("SELECT * FROM questions WHERE chapter_doc=? ORDER BY used, "
                       "CASE WHEN lower(concept)=lower(?) THEN 0 ELSE 1 END, difficulty LIMIT ?",
                       (doc_id, concept or "", k)).fetchall()
    return [{**dict(r), "options": json.loads(r["options"] or "[]")} for r in rows]


def question(qid: int) -> dict | None:
    r = db().execute("SELECT * FROM questions WHERE id=?", (qid,)).fetchone()
    return {**dict(r), "options": json.loads(r["options"] or "[]")} if r else None


def solution_text(q: dict) -> str:
    """Find where the solutions PDF answers this question (same label, nearby wording)."""
    hits = sources.search(q["chapter_doc"], f"{q['label']} {q['text'][:160]}", k=3)
    sol = [h for h in hits if h["kind"] == "solution"]
    return "\n\n".join(f"[[{h['doc_id']}:{h['page']}]] {h['text']}" for h in sol)[:3500]


# ---------------- keep everything built ----------------
async def plan_chapter(doc_id: int) -> None:
    """An agent reads the whole module and plans the chapter (map + ideas + question needs) in one pass; if it
    fails, the chat model builds the map and the ledger is built from it afterwards."""
    from . import builders
    if not await builders.plan(doc_id):
        await build_map(doc_id)


def ensure_built(doc_id: int) -> list[str]:
    """Kick off any missing or stale builds in the background; returns what is building."""
    con = db()
    doc = con.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
    jobs = []
    read = con.execute("SELECT COUNT(*) FROM pages WHERE doc_id=? AND clean IS NOT NULL", (doc_id,)).fetchone()[0]
    b = con.execute("SELECT pages FROM built WHERE doc_id=? AND what='map'", (doc_id,)).fetchone()
    if read and (not b or read >= b["pages"] * 1.25 + 4):
        jobs.append(("map", doc_id, plan_chapter(doc_id)))
    ch_docs = sources.chapter_docs(con, doc_id, enabled_only=True)
    has_cts = any(d["kind"] == "cts" for d in ch_docs)
    for d in ch_docs:
        if has_cts:
            if d["kind"] != "cts":
                continue
        else:
            if d["kind"] not in ("solution", "module"):
                continue
        p = tutor.ocr_progress(d["id"])
        bb = con.execute("SELECT pages FROM built WHERE doc_id=? AND what='bank'", (d["id"],)).fetchone()
        if p["done"] and p["done"] == p["total"] and not bb:  # every page readable: index the questions now
            jobs.append(("bank", d["id"], build_bank(d["id"], doc_id, source_kind=d["kind"])))
    from . import ledger, style  # what each idea needs to be taught, and what each question needs
    if b and not jobs and not style.get(doc_id):  # the chapter's own notation and answer style
        jobs.append(("style", doc_id, style.ensure(doc_id)))
    if not any(w in ("map", "bank") for w, _, _ in jobs) and ledger.needs_build(doc_id):
        jobs.append(("ideas", doc_id, ledger.build_all(doc_id)))
    try:  # answer keys ahead of time, so a timed test starts instantly
        if not jobs and not any(d == doc_id for d, _ in _building) and \
                con.execute("SELECT 1 FROM questions WHERE chapter_doc=? AND (answer IS NULL)", (doc_id,)).fetchone():
            jobs.append(("keys", doc_id, _prepare_keys(doc_id)))
    except Exception:
        pass  # answer column appears once exam mode has run once
    started = []
    for what, did, coro in jobs:
        if (did, what) in _building:
            coro.close()
            continue

        def run(c=coro, key=(did, what)):  # own thread + loop: slow DB/LLM work never blocks the server
            from . import profile
            profile.current.set(key[0])  # prompts for this build are adapted to the chapter's subject
            try:
                asyncio.run(c)
            except Exception as e:  # a failed build retries on the next turn
                print("curriculum build failed", key, e, flush=True)
                _record_fail(key[0], key[1], str(e))
            else:
                _clear_fail(key[0], key[1])
            finally:
                _building.discard(key)
        _building.add((did, what))
        threading.Thread(target=run, daemon=True).start()
        started.append(what)
    return started + [w for (d, w) in _building if d == doc_id and w not in started]


def build_errors(doc_id: int) -> dict[str, str]:
    """Last recorded failure per build kind, for the UI (empty when every build came back clean)."""
    con = db()
    return {r["what"]: r["error"] for r in con.execute("SELECT what, error FROM build_fail WHERE doc_id=?", (doc_id,))}


def _record_fail(did: int, what: str, err: str) -> None:
    try:
        con = db()
        con.execute("INSERT OR REPLACE INTO build_fail(doc_id,what,error,ts) VALUES(?,?,?,?)",
                    (did, what, err[:300], time.time()))
        con.commit()
    except Exception:
        pass


def _clear_fail(did: int, what: str) -> None:
    try:
        con = db()
        con.execute("DELETE FROM build_fail WHERE doc_id=? AND what=?", (did, what))
        con.commit()
    except Exception:
        pass


# ---------------- misconceptions ----------------
def note_misconception(doc_id: int, name: str, evidence: str) -> None:
    con = db()
    con.execute("INSERT INTO misconceptions(doc_id,name,evidence,ts) VALUES(?,?,?,?) ON CONFLICT(doc_id,name) "
                "DO UPDATE SET count=count+1, evidence=?, resolved=0, ts=?",
                (doc_id, name, evidence[:300], time.time(), evidence[:300], time.time()))
    con.commit()


def resolve_misconception(doc_id: int, name: str) -> None:
    con = db()
    con.execute("UPDATE misconceptions SET resolved=1 WHERE doc_id=? AND lower(name)=lower(?)", (doc_id, name))
    con.commit()


def active_misconceptions(doc_id: int) -> list[dict]:
    return [dict(r) for r in db().execute(
        "SELECT name, evidence, count FROM misconceptions WHERE doc_id=? AND resolved=0 ORDER BY count DESC, ts DESC LIMIT 6", (doc_id,))]


# ---------- mastery gate: the teacher may not call a concept mastered on vibes ----------
GATE = {"streak": 2, "right": 3, "cts": 1}


def record_answer(doc_id: int, concept: str, correct: bool, from_cts: bool, hinted: bool) -> None:
    con = db()
    con.execute("INSERT OR IGNORE INTO evidence(doc_id, concept) VALUES(?,?)", (doc_id, concept))
    if correct and not hinted:
        con.execute("UPDATE evidence SET streak=streak+1, right=right+1, cts_right=cts_right+? WHERE doc_id=? AND concept=?",
                    (int(from_cts), doc_id, concept))
    elif not correct:
        con.execute("UPDATE evidence SET streak=0, wrong=wrong+1 WHERE doc_id=? AND concept=?", (doc_id, concept))
    con.commit()


def gate(doc_id: int, concept: str) -> tuple[bool, str]:
    """(passed, what is still needed)."""
    con = db()
    e = con.execute("SELECT * FROM evidence WHERE doc_id=? AND concept=?", (doc_id, concept)).fetchone()
    has_bank = con.execute("SELECT 1 FROM questions WHERE chapter_doc=? AND concept=?", (doc_id, concept)).fetchone()
    streak, right, cts = (e["streak"], e["right"], e["cts_right"]) if e else (0, 0, 0)
    need = []
    if streak < GATE["streak"]:
        need.append(f"{GATE['streak'] - streak} more right in a row without hints")
    if right < GATE["right"]:
        need.append(f"{GATE['right'] - right} more correct answers in total")
    if has_bank and cts < GATE["cts"]:
        need.append("one CTS question solved")
    return (not need, "; ".join(need))


def evidence_line(doc_id: int, concept: str) -> str:
    e = db().execute("SELECT * FROM evidence WHERE doc_id=? AND concept=?", (doc_id, concept)).fetchone()
    return f"right {e['right']}, streak {e['streak']}, CTS {e['cts_right']}, wrong {e['wrong']}" if e else "no answers yet"


async def _prepare_keys(doc_id: int) -> None:
    from . import builders, exam
    try:  # an agent first: it reads the solutions PDF and checks answers with SymPy; the chat model mops up the rest
        await builders.keys(doc_id)
    except Exception as e:
        print("agent keys failed", doc_id, e, flush=True)
    con = exam.db()
    tried: set[int] = set()
    while True:
        qs = [{**dict(r), "options": json.loads(r["options"] or "[]")} for r in con.execute(
            "SELECT * FROM questions WHERE chapter_doc=? AND answer IS NULL", (doc_id,)) if r["id"] not in tried][:12]
        if not qs:
            return
        tried.update(q["id"] for q in qs)  # never retry the same question forever
        try:
            await exam._ensure_keys(con, qs)
        except Exception:
            continue
