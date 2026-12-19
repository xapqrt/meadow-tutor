"""Lesson generation, grading and mastery tracking. The LLM writes content; this module owns the policy."""
from __future__ import annotations

import asyncio
import json
import re
import subprocess
import sys
import time
from pathlib import Path

from . import fmt, library, llm, pedagogy as P, verify

ROOT = Path(__file__).resolve().parent.parent.parent
OCR_PY = ROOT / "ocr" / ".venv" / "bin" / "python"
OCR_WORKER = Path(__file__).resolve().parent / "ocr_worker.py"

EXTRA_SCHEMA = """
CREATE TABLE IF NOT EXISTS lessons(
  id INTEGER PRIMARY KEY, doc_id INTEGER, start_page INTEGER, end_page INTEGER, data TEXT,
  UNIQUE(doc_id, start_page, end_page));
CREATE TABLE IF NOT EXISTS messages(
  id INTEGER PRIMARY KEY, doc_id INTEGER, role TEXT, text TEXT, ts REAL DEFAULT (strftime('%s','now')));
CREATE TABLE IF NOT EXISTS skills(
  doc_id INTEGER, concept TEXT, p REAL, attempts INTEGER DEFAULT 0, PRIMARY KEY(doc_id, concept));
CREATE TABLE IF NOT EXISTS sheets(
  id INTEGER PRIMARY KEY, doc_id INTEGER, title TEXT, markdown TEXT, ts REAL DEFAULT (strftime('%s','now')));
CREATE TABLE IF NOT EXISTS prefs(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS concept_media(doc_id INTEGER, concept TEXT, spec TEXT, ts REAL);
CREATE TABLE IF NOT EXISTS practices(
  id INTEGER PRIMARY KEY, doc_id INTEGER, title TEXT, data TEXT, ts REAL);
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY, doc_id INTEGER, kind TEXT, ts REAL DEFAULT (strftime('%s','now')));
CREATE TABLE IF NOT EXISTS goals(
  id INTEGER PRIMARY KEY, day TEXT UNIQUE, text TEXT, concepts INTEGER, cts INTEGER, review INTEGER, summary TEXT);
CREATE TABLE IF NOT EXISTS mistakes(
  id INTEGER PRIMARY KEY, doc_id INTEGER, concept TEXT, question TEXT, student TEXT, tag TEXT,
  confidence TEXT, ts REAL DEFAULT (strftime('%s','now')));
"""


def _init_tutor(con):
    con.executescript(EXTRA_SCHEMA)
    for stmt in ("ALTER TABLE lessons ADD COLUMN ts REAL", "ALTER TABLE messages ADD COLUMN kind TEXT DEFAULT 'text'",
                 "ALTER TABLE messages ADD COLUMN ref INTEGER", "ALTER TABLE sheets ADD COLUMN kind TEXT DEFAULT 'formula'",
                 "ALTER TABLE sheets ADD COLUMN updated REAL"):
        try:
            con.execute(stmt)
        except Exception:
            pass  # column already there
    con.executescript("""
        CREATE INDEX IF NOT EXISTS idx_messages_doc_ts ON messages(doc_id, ts);
        CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);
        CREATE INDEX IF NOT EXISTS idx_events_doc_kind ON events(doc_id, kind, ts);
        CREATE INDEX IF NOT EXISTS idx_mistakes_doc_ts ON mistakes(doc_id, ts);
        CREATE INDEX IF NOT EXISTS idx_sheets_doc_ts ON sheets(doc_id, ts);
    """)


def db():
    return library.db_init("tutor", _init_tutor)


# ---------------- OCR ----------------
# Pass 1 (instant): fastocr reads pages with no text layer via Apple Vision, in seconds.
# Pass 2 (quality): ONE PaddleOCR-VL worker upgrades pages, most important first (see ocr_worker.py).
_quality: subprocess.Popen | None = None
_UPGRADABLE = ("SELECT 1 FROM pages p JOIN documents d ON d.id=p.doc_id WHERE COALESCE(d.enabled,1)=1 AND d.ocr='yes' AND "
               "(p.clean IS NULL OR p.method='vision' OR (p.method='textlayer' AND p.garbled=1)) LIMIT 1")


def kick_quality() -> None:
    """Make sure the single quality worker is running while anything is left to upgrade (it exits when done)."""
    global _quality
    if _quality is not None and _quality.poll() is None:
        return
    if not OCR_PY.exists() or not db().execute(_UPGRADABLE).fetchone():
        return
    _quality = subprocess.Popen([str(OCR_PY), str(OCR_WORKER)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def _quality_running() -> bool:
    return _quality is not None and _quality.poll() is None


async def ensure_ocr(doc_id: int, lo: int, hi: int) -> None:
    """The teacher needs pages lo..hi: read any unread ones instantly (Vision, seconds) and put them first in the
    quality queue. Never waits on the slow model."""
    from . import fastocr
    if not ocr_allowed(doc_id):
        return
    fastocr.want(doc_id, lo, hi)
    missing = db().execute("SELECT COUNT(*) FROM pages WHERE doc_id=? AND n BETWEEN ? AND ? AND clean IS NULL",
                           (doc_id, lo, hi)).fetchone()[0]
    if missing:
        await asyncio.to_thread(fastocr.read_now, doc_id)
    kick_quality()


def _ocr_busy() -> bool:
    from . import fastocr
    return _quality_running() or fastocr.busy()


def ensure_ocr_bg(doc_id: int, lo: int, hi: int) -> None:
    """Pages coming up next in the lesson: first in the quality queue."""
    from . import fastocr
    if not ocr_allowed(doc_id):
        return
    fastocr.want(doc_id, lo, hi)
    if db().execute("SELECT 1 FROM pages WHERE doc_id=? AND clean IS NULL LIMIT 1", (doc_id,)).fetchone():
        fastocr.start(doc_id)
    kick_quality()


def ocr_allowed(doc_id: int) -> bool:
    r = db().execute("SELECT ocr FROM documents WHERE id=?", (doc_id,)).fetchone()
    return bool(r) and r[0] == "yes"


def set_ocr(doc_id: int, yes: bool) -> None:
    """The student's answer to "read this with OCR?". No stops any reading of it at once."""
    con = db()
    con.execute("UPDATE documents SET ocr=? WHERE id=?", ("yes" if yes else "no", doc_id))
    con.commit()
    if yes:
        start_background_ocr(doc_id)
    else:
        stop_ocr(doc_id)


def stop_ocr(doc_id: int) -> None:
    """Stop reading one document: its Vision pass now, and the quality worker unless another document wants it."""
    global _quality
    from . import fastocr
    fastocr.stop(doc_id)
    if not db().execute(_UPGRADABLE).fetchone():
        if _quality is not None and _quality.poll() is None:
            _quality.terminate()
        _quality = None
        # a worker started before a restart isn't ours to hold, but it is still ours to stop
        subprocess.run(["/usr/bin/pkill", "-f", str(OCR_WORKER)], capture_output=True)


def start_background_ocr(doc_id: int) -> None:
    """A new or unread document: instant pass now, then the quality worker. Only with the student's yes."""
    from . import fastocr
    if ocr_allowed(doc_id):
        fastocr.start(doc_id)


def ocr_progress(doc_id: int) -> dict:
    from . import fastocr
    con = db()
    total, done = con.execute("SELECT COUNT(*), SUM(clean IS NOT NULL) FROM pages WHERE doc_id=?",
                              (doc_id,)).fetchone()
    upgrade = con.execute("SELECT COUNT(*) FROM pages WHERE doc_id=? AND (method='vision' OR (method='textlayer' AND garbled=1))",
                          (doc_id,)).fetchone()[0]
    choice = con.execute("SELECT ocr FROM documents WHERE id=?", (doc_id,)).fetchone()
    choice = choice[0] if choice else None
    return {"total": total, "done": done or 0, "upgrade": upgrade, "choice": choice,
            "running": fastocr.busy(doc_id) or (choice == "yes" and _quality_running() and bool(upgrade or (done or 0) < total))}


# ---------------- lessons ----------------
LESSON_SCHEMA = {
    "type": "object",
    "properties": {
        "concept": {"type": "string"},
        "subject": {"type": "string"},
        "blocks": {"type": "array", "items": {
            "type": "object",
            "properties": {
                "type": {"type": "string", "enum": ["explain", "equation", "diagram", "worked_example",
                                                     "predict", "check", "recap"]},
                "text": {"type": "string"},
                "latex": {"type": "string"},
                "title": {"type": "string"},
                "steps": {"type": "array", "items": {"type": "object", "properties": {
                    "say": {"type": "string"}, "latex": {"type": "string"}}, "required": ["say"]}},
                "diagram": {"type": "object", "properties": {
                    "xrange": {"type": "array", "items": {"type": "number"}},
                    "yrange": {"type": "array", "items": {"type": "number"}},
                    "points": {"type": "array", "items": {"type": "object", "properties": {
                        "x": {"type": "number"}, "y": {"type": "number"}, "label": {"type": "string"},
                        "draggable": {"type": "boolean"}}}},
                    "readouts": {"type": "array", "items": {"type": "object", "properties": {
                        "label": {"type": "string"}, "expr": {"type": "string"}}}},
                    "vectors": {"type": "array", "items": {"type": "object", "properties": {
                        "x1": {"type": "number"}, "y1": {"type": "number"},
                        "x2": {"type": "number"}, "y2": {"type": "number"}, "label": {"type": "string"}}}},
                    "curves": {"type": "array", "items": {"type": "object", "properties": {
                        "expr": {"type": "string"}, "label": {"type": "string"}}}},
                    "circles": {"type": "array", "items": {"type": "object", "properties": {
                        "cx": {"type": "number"}, "cy": {"type": "number"}, "r": {"type": "number"}}}},
                    "sliders": {"type": "array", "items": {"type": "object", "properties": {
                        "name": {"type": "string"}, "min": {"type": "number"}, "max": {"type": "number"},
                        "value": {"type": "number"}}}},
                    "caption": {"type": "string"}}},
                "question": {"type": "string"},
                "format": {"type": "string", "enum": ["mcq", "integer", "typed"]},
                "options": {"type": "array", "items": {"type": "string"}},
                "answer": {"type": "string"},
                "solution": {"type": "string"},
                "misconceptions": {"type": "array", "items": {"type": "string"}},
                "sympy_check": {"type": "object", "properties": {
                    "expr": {"type": "string"}, "expected": {"type": "string"}}},
                "source_page": {"type": "integer"},
            },
            "required": ["type"]}},
    },
    "required": ["concept", "blocks"],
}

LESSON_TASK = """Task: teach ONE atomic concept from the module excerpt below to a beginner, as lesson blocks.
Order: (1) explain: 2-4 short sentences with the core idea; (2) equation: the key relation; (3) diagram: a \
clean labelled diagram when the idea is geometric/graphical (points, vectors, circles, curves in plain x,y; \
curve expr uses x and slider names, e.g. "a*x^2"; omit if a diagram does not help). Make diagrams \
INTERACTIVE where it teaches: set one point `draggable` and add `readouts` ({label, expr}) computed live from the \
dragged point's coordinates px, py (e.g. {"label":"|z|","expr":"sqrt(px^2+py^2)"}, {"label":"arg z (deg)", \
"expr":"atan2(py,px)*180/pi"}); use sliders for parameters; (4) worked_example: take a \
real solved example from the excerpt, 3-6 steps, each with `say` and `latex`; (4b) after the worked example add ONE more worked_example titled "Now you finish it" whose LAST step has say=\"Your turn: ...\" and no latex (backward fading); (5) predict: a quick \
predict-then-reveal question BEFORE a result is shown if useful; (6) check: ONE unassisted question \
(format mcq with 4 options, integer, or typed) with the correct `answer`, a step-by-step `solution`, and \
`misconceptions`: 2-3 likely wrong-answer reasons, and `sympy_check` = {expr, expected} in SymPy syntax \
(I = imaginary unit, ** or ^ for powers) where `expr` COMPUTES the result from the problem statement independently \
and `expected` is your `answer` as a SymPy value; omit sympy_check only when the answer is not a closed-form value; \
(7) recap: one line. Explain in your own clearest way, the module is the source of truth for facts and problems.
Draw questions and examples from the excerpt (inspired by CTS style). Be concise: plain words, no filler. \
Use LaTeX inside $...$ in all text fields, including every entry of `options` (e.g. "$\\pm(3+2i)$"); `latex` fields hold raw LaTeX with no $ delimiters. \
Set source_page to the excerpt page the block came from. Do not invent facts that are not in the excerpt \
or derivable; the OCR text may contain small errors, so correct obvious ones and keep the maths valid."""


def _doc_context(con, doc_id: int, lo: int, hi: int) -> str:
    rows = con.execute("SELECT n, COALESCE(clean,text) FROM pages WHERE doc_id=? AND n BETWEEN ? AND ? ORDER BY n",
                       (doc_id, lo, hi)).fetchall()
    return "\n\n".join(f"[module page {n}]\n{t}" for n, t in rows)


def verify_blocks(blocks: list[dict]) -> list[str]:
    """Run SymPy on every block that carries a sympy_check; stamps block['verified'] True/False/None."""
    bad = []
    for b in blocks:
        sc = b.get("sympy_check")
        if b.get("type") in ("check", "predict") and isinstance(sc, dict):
            r = verify.check(sc.get("expr"), sc.get("expected"))
            b["verified"] = r
            if r is False:
                bad.append(str(b.get("question") or b.get("text"))[:120])
    return bad


def get_style(con) -> str:
    r = con.execute("SELECT v FROM prefs WHERE k='style'").fetchone()
    return r["v"] if r else ""


async def make_lesson(doc_id: int, start: int, count: int = 4, force: bool = False, style: str | None = None) -> dict:
    con = db()
    doc = con.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
    end = min(start + count - 1, doc["pages"])
    if not force:
        row = con.execute("SELECT id, data FROM lessons WHERE doc_id=? AND start_page=? AND end_page=?",
                          (doc_id, start, end)).fetchone()
        if row:
            return {"id": row["id"], "start": start, "end": end, **json.loads(row["data"])}
    await ensure_ocr(doc_id, start, end)
    style = style if style is not None else get_style(con)
    prompt = (P.SYSTEM_PROMPT + f"\n\nSubject: {doc['subject']}. Chapter: {doc['chapter']}.\n" + LESSON_TASK +
              (f"\n\nTHE STUDENT ASKED TO BE TAUGHT THIS WAY, follow it in every explanation: {style}" if style else "") +
              "\n\nExcerpt:\n" + _doc_context(con, doc_id, start, end))
    data = await llm.ask(prompt, schema=LESSON_SCHEMA, model="balanced", timeout=420)
    bad = verify_blocks(data.get("blocks", []))
    if bad:  # SymPy disagrees with the model's own answer: ask once to recompute, then keep whatever we get flagged
        data = await llm.ask(prompt + "\n\nIMPORTANT: independent SymPy verification FAILED for these questions: " +
                             "; ".join(bad) + ". Recompute carefully and fix `answer`, `options`, `solution` and "
                             "`sympy_check`.", schema=LESSON_SCHEMA, model="balanced", timeout=420)
        verify_blocks(data.get("blocks", []))
    existing = con.execute("SELECT id FROM lessons WHERE doc_id=? AND start_page=? AND end_page=?",
                           (doc_id, start, end)).fetchone()
    if existing:  # rebuilt in place (re-teach): keep its id and its place in the conversation
        con.execute("UPDATE lessons SET data=? WHERE id=?", (json.dumps(data), existing["id"]))
        con.commit()
        return {"id": existing["id"], "start": start, "end": end, **data}
    cur = con.execute("INSERT INTO lessons(doc_id,start_page,end_page,data,ts) VALUES(?,?,?,?,?)",
                      (doc_id, start, end, json.dumps(data), time.time()))
    con.execute("INSERT INTO messages(doc_id,role,text,kind,ref) VALUES(?,?,?,?,?)",
                (doc_id, "tutor", data.get("concept", ""), "lesson", cur.lastrowid))
    con.commit()
    return {"id": cur.lastrowid, "start": start, "end": end, **data}


# ---------------- chat / grading ----------------
CHAT_SCHEMA = {
    "type": "object",
    "properties": {
        "text": {"type": "string"},
        "graded": {"type": "boolean"},
        "correct": {"type": "boolean"},
        "error_tag": {"type": "string", "enum": list(P.ERROR_TAGS)},
        "misconception": {"type": "string"},
        "give_up_reveal": {"type": "boolean"},
        "action": {"type": "string", "enum": ["none", "teach", "reteach", "publish_sheet"]},
        "style_note": {"type": "string"},
        "teach_from_page": {"type": "integer"},
        "sheet_title": {"type": "string"},
        "sheet_kind": {"type": "string", "enum": ["formula", "notes", "summary", "mindmap", "mistakes"]},
        "sheet_markdown": {"type": "string"},
    },
    "required": ["text", "graded"],
}


def get_p(con, doc_id: int, concept: str) -> float:
    r = con.execute("SELECT p FROM skills WHERE doc_id=? AND concept=?", (doc_id, concept)).fetchone()
    return r["p"] if r else P.BKT["p_init"]


ACTIONS = """
ACTIONS (set `action`):
- "teach": the student asks you to teach / start / continue a chapter or concept. Set teach_from_page to the \
module page to start from (default: where they left off; 1 if new). Keep `text` to one short line.
- "publish_sheet": the student asks you to make/publish a formula sheet, revision notes, summary, cheat sheet, \
mind map (nested bullet outline) or mistake sheet; set sheet_kind accordingly. Write the COMPLETE document in `sheet_markdown` (Markdown, $LaTeX$ for maths, `##` headings, \
compact tables/bullets, every formula needed, grouped by topic; use only the SOURCE MATERIAL below and the lessons \
taught; do not invent), a short `sheet_title`, and one line in `text` saying it is ready.
- "reteach": the student wants THIS concept taught again or differently (simpler, like they are five, with another \
example, shorter...). Put one line in `text` and set style_note; the lesson is rebuilt in that style.
- "none": ordinary reply or answer grading.

`style_note`: set it whenever the student states HOW they want to be taught from now on ("like I'm five", "more \
intuition", "shorter", "use Hinglish"); leave empty otherwise. Honour it in `text` immediately.
You are in a free conversation. If a practice question is pending and the message attempts it, grade it \
(graded=true). If the message is anything else (a doubt, a request, small talk, a style change) answer it naturally \
with graded=false and never insist on the question first.
"""


async def _sources_for(con, doc_id: int, message: str) -> str:
    """Pick source pages for 'publish a sheet' style requests: docs named in the message (OCR'd on demand),
    else the chapter's CTS/solutions, else whatever module pages were already read plus lessons taught."""
    doc = con.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
    words = [w for w in re.findall(r"[a-z]+\d+|\d+", message.lower().replace(" ", "")) if len(w) > 1]
    cands = con.execute("SELECT * FROM documents WHERE chapter IS ? OR id=?", (doc["chapter"], doc_id)).fetchall()
    named = [d for d in cands if any(w in d["name"].lower().replace(" ", "") for w in words)]
    pick = named or [d for d in cands if d["kind"] in ("cts", "solution")]
    out = []
    if pick:
        pick = pick[:3]
        await asyncio.gather(*[ensure_ocr(d["id"], 1, min(d["pages"], 14)) for d in pick])
        for d in pick:
            rows = con.execute("SELECT n, COALESCE(clean,text) t FROM pages WHERE doc_id=? AND n<=14 ORDER BY n",
                               (d["id"],)).fetchall()
            out.append(("\n".join(f"[{d['name']} p{r['n']}] {r['t']}" for r in rows))[: 26000 // len(pick)])
    else:
        rows = con.execute("SELECT n, clean FROM pages WHERE doc_id=? AND clean IS NOT NULL ORDER BY n", (doc_id,)).fetchall()
        out.append("\n".join(f"[module p{r['n']}] {r['clean']}" for r in rows)[:26000])
    taught = con.execute("SELECT data FROM lessons WHERE doc_id=? ORDER BY start_page", (doc_id,)).fetchall()
    lessons = []
    for r in taught:
        d = json.loads(r["data"])
        eqs = [b.get("latex") for b in d.get("blocks", []) if b.get("type") == "equation" and b.get("latex")]
        lessons.append(f"- {d.get('concept')}: " + "; ".join(eqs))
    return "SOURCE MATERIAL:\n" + "\n\n".join(out) + "\n\nLESSONS TAUGHT SO FAR:\n" + "\n".join(lessons)


_CITE = re.compile(r"\[\[(\d+):(\d+)\]\]")


def _excerpts(doc_id: int, message: str, k: int = 3) -> str:
    """The few pages of the chapter that actually match the question, in the exact [[doc:page]] form the
    frontend turns into a clickable citation. Grounds normal answers the way the sheet path already is."""
    from . import sources as S
    try:
        hits = S.search(doc_id, message, k=k)
    except Exception:
        return ""
    if not hits:
        return ""
    blocks = []
    for h in hits:
        body = (h.get("text") or "").strip()[:1200]
        blocks.append(f"[[{h['doc_id']}:{h['page']}]] {h['name']} p{h['page']}\n{body}")
    return "SOURCE EXCERPTS (cite as [[doc_id:page]]):\n" + "\n\n".join(blocks)


def _citations(con, text: str) -> tuple[str, list[dict]]:
    """Keep only citations whose page exists, drop invented ones, and return them for the client."""
    found: list[tuple[int, int]] = []

    def keep(m: re.Match) -> str:
        d, p = int(m.group(1)), int(m.group(2))
        if not con.execute("SELECT 1 FROM pages WHERE doc_id=? AND n=?", (d, p)).fetchone():
            return ""
        if (d, p) not in found:
            found.append((d, p))
        return m.group(0)

    return _CITE.sub(keep, text), [{"doc_id": d, "page": p} for d, p in found]



async def chat(doc_id: int, lesson: dict | None, message: str, check: dict | None, confidence: str | None,
               hints_used: int, seconds: float | None, source: str = "lesson", lesson_id: int | None = None) -> dict:
    con = db()
    history = con.execute("SELECT role, text FROM messages WHERE doc_id=? AND kind='text' ORDER BY id DESC LIMIT 10",
                          (doc_id,)).fetchall()[::-1]
    hist = "\n".join(f"{r['role']}: {r['text']}" for r in history)
    doc = con.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
    ctx = f"Chapter: {doc['subject']} / {doc['chapter']} (module has {doc['pages']} pages).\n"
    cur_lesson = None
    if lesson_id:
        row = con.execute("SELECT * FROM lessons WHERE id=?", (lesson_id,)).fetchone()
        if row:
            cur_lesson = (row["start_page"], row["end_page"], json.loads(row["data"]))
    if cur_lesson:
        d = cur_lesson[2]
        gist = []
        for b in d.get("blocks", []):
            if b.get("type") in ("explain", "recap"):
                gist.append(b.get("text", ""))
            elif b.get("type") == "equation":
                gist.append("Formula: " + (b.get("latex") or ""))
        ctx += f"Current concept: {d.get('concept')} (module pages {cur_lesson[0]}-{cur_lesson[1]}). What the lesson said:\n" + "\n".join(gist) + "\n"
    elif lesson:
        ctx += f"Current concept: {lesson.get('concept')}\n"
    style = get_style(con)
    if style:
        ctx += f"Student's saved teaching style: {style}\n"
    wants_sheet = bool(re.search(r"sheet|notes|summar|formula|cheat|revision|publish", message, re.I)) and not check
    if wants_sheet:
        ctx += await _sources_for(con, doc_id, message) + "\n"
    elif len(message) > 8 and not check:
        ctx += _excerpts(doc_id, message) + "\n"
    if check:
        ctx += ("PENDING CHECK QUESTION (the student's message is probably an answer to it).\n"
                f"Question: {check.get('question')}\nFormat: {check.get('format')}\nOptions: {check.get('options')}\n"
                f"Verified answer: {check.get('answer')}\nVerified solution: {check.get('solution')}\n"
                f"Known wrong-answer reasons: {check.get('misconceptions')}\n"
                f"Student confidence: {confidence}. Hints used: {hints_used}.\n"
                "Grade against the VERIFIED answer only. If wrong: set error_tag, do NOT reveal the full solution; "
                "ask them to explain why they chose that step, or give one minimal hint (refute the flawed "
                "assumption if confidence was certain). If correct: confirm specifically what they did well in one "
                "line. If the student is clearly giving up or asks for the answer without an attempt, set "
                "give_up_reveal=false and ask for their work first.\n")
    prompt = (P.SYSTEM_PROMPT + "\n" + ACTIONS + "\n" + ctx + f"\nRecent chat:\n{hist}\n\nStudent: {message}\n\n"
              "Reply as the tutor in `text` (short, Markdown with $LaTeX$). Set graded=true only if you graded a "
              "check answer. If you use a fact from a SOURCE EXCERPT or the module pages, put its citation "
              "[[doc_id:page]] right after that claim — those numbers only, exactly as given. Never cite a page "
              "that is not in the context, and never invent a page number.")
    out = await llm.ask(prompt, schema=CHAT_SCHEMA, model="balanced" if wants_sheet else "fast",
                        timeout=420 if wants_sheet else 240)
    out["text"], cites = _citations(con, out.get("text") or "")
    out["citations"] = cites
    con.execute("INSERT INTO messages(doc_id,role,text) VALUES(?,?,?)", (doc_id, "student", message))
    con.execute("INSERT INTO messages(doc_id,role,text) VALUES(?,?,?)", (doc_id, "tutor", out["text"]))
    if out.get("style_note"):
        con.execute("INSERT INTO prefs(k,v) VALUES('style',?) ON CONFLICT(k) DO UPDATE SET v=?",
                    (out["style_note"], out["style_note"]))
        con.commit()
    if out.get("action") == "publish_sheet" and out.get("sheet_markdown"):
        cur = con.execute("INSERT INTO sheets(doc_id,title,markdown,kind,updated) VALUES(?,?,?,?,?)",
                          (doc_id, out.get("sheet_title") or "Notes", fmt.clean(out["sheet_markdown"]),
                           out.get("sheet_kind") or "formula", time.time()))
        out["sheet"] = {"id": cur.lastrowid, "title": out.get("sheet_title") or "Notes"}
        con.execute("INSERT INTO messages(doc_id,role,text,kind,ref) VALUES(?,?,?,?,?)",
                    (doc_id, "tutor", out["sheet"]["title"], "sheet", cur.lastrowid))
        out.pop("sheet_markdown", None)
    mastery = None
    if check and out.get("graded"):
        concept = (lesson or {}).get("concept", "concept")
        p0 = get_p(con, doc_id, concept)
        tag = out.get("error_tag") or ""
        if out.get("correct") or tag in P.MASTERY_TAGS:
            mastery = P.bkt_update(p0, bool(out.get("correct")), check.get("format", "mcq"), hints_used > 0)
            con.execute("INSERT INTO skills(doc_id,concept,p,attempts) VALUES(?,?,?,1) "
                        "ON CONFLICT(doc_id,concept) DO UPDATE SET p=?, attempts=attempts+1",
                        (doc_id, concept, mastery, mastery))
        if not out.get("correct"):
            con.execute("INSERT INTO mistakes(doc_id,concept,question,student,tag,confidence) VALUES(?,?,?,?,?,?)",
                        (doc_id, concept, check.get("question"), message, tag, confidence))
        else:
            kind = {"lesson": "concept_done", "cts": "cts_done", "warmup": "review_done"}.get(source, "concept_done")
            con.execute("INSERT INTO events(doc_id,kind) VALUES(?,?)", (doc_id, kind))
            if kind == "concept_done":  # keep auto-updating sheets current as you learn
                asyncio.create_task(update_sheets_for_doc(doc_id))
    con.commit()
    out["mastery"] = mastery
    out["advance"] = bool(mastery and mastery >= P.MASTERY)
    return out


# =====================================================================================
# warm-up, CTS practice, mistakes, sheet auto-update, daily goal, chapters
# =====================================================================================
def _all_checks(con, doc_id: int) -> list[dict]:
    """Every question we have a verified answer for: lesson checks + earlier practice items."""
    out = []
    for r in con.execute("SELECT data FROM lessons WHERE doc_id=?", (doc_id,)):
        d = json.loads(r["data"])
        for b in d.get("blocks", []):
            if b.get("type") == "check" and b.get("question"):
                out.append({**b, "concept": d.get("concept")})
    for r in con.execute("SELECT data FROM practices WHERE doc_id=?", (doc_id,)):
        for it in json.loads(r["data"]).get("items", []):
            if it.get("question"):
                out.append(it)
    return out


def _save_practice(con, doc_id: int, title: str, items: list[dict]) -> dict:
    data = {"title": title, "items": items}
    cur = con.execute("INSERT INTO practices(doc_id,title,data,ts) VALUES(?,?,?,?)",
                      (doc_id, title, json.dumps(data), time.time()))
    con.execute("INSERT INTO messages(doc_id,role,text,kind,ref) VALUES(?,?,?,?,?)",
                (doc_id, "tutor", title, "practice", cur.lastrowid))
    con.commit()
    return {"id": cur.lastrowid, **data}


def warmup(doc_id: int, n: int = 3) -> dict:
    """Session opener: your past mistakes first, then the weakest concepts. No model call needed."""
    con = db()
    if con.execute("SELECT 1 FROM practices WHERE doc_id=? AND title='Warm-up' AND ts>?",
                   (doc_id, time.time() - 6 * 3600)).fetchone():
        return {"items": []}  # already warmed up this session
    checks = _all_checks(con, doc_id)
    by_q = {c["question"]: c for c in checks}
    picked: list[dict] = []
    for r in con.execute("SELECT question FROM mistakes WHERE doc_id=? ORDER BY ts DESC", (doc_id,)):
        c = by_q.get(r["question"])
        if c and c not in picked:
            picked.append(c)
        if len(picked) >= n:
            break
    if len(picked) < n:
        weak = {r["concept"]: r["p"] for r in con.execute("SELECT concept,p FROM skills WHERE doc_id=?", (doc_id,))}
        for c in sorted(checks, key=lambda c: weak.get(c.get("concept"), 1.0)):
            if c not in picked:
                picked.append(c)
            if len(picked) >= n:
                break
    if not picked:
        return {"items": []}
    items = picked[:n]
    return _save_practice(con, doc_id, "Warm-up", items)


CTS_SCHEMA = {
    "type": "object",
    "properties": {"items": {"type": "array", "items": {"type": "object", "properties": {
        "doc_id": {"type": "integer"}, "page": {"type": "integer"}, "label": {"type": "string"},
        "question": {"type": "string"}, "format": {"type": "string", "enum": ["mcq", "integer", "typed"]},
        "options": {"type": "array", "items": {"type": "string"}},
        "answer": {"type": "string"}, "solution": {"type": "string"},
        "misconceptions": {"type": "array", "items": {"type": "string"}},
        "sympy_check": {"type": "object", "properties": {"expr": {"type": "string"}, "expected": {"type": "string"}}},
        "from_key": {"type": "boolean"},
        "solution_doc_id": {"type": "integer"}, "solution_page": {"type": "integer"},
    }, "required": ["doc_id", "page", "label", "question", "answer"]}}},
    "required": ["items"],
}


async def cts_practice(doc_id: int, concept: str, only_docs: list[int] | None = None) -> dict:
    """After a concept: pick CTS questions on it from the student's own CTS PDFs, shown as the original page image."""
    con = db()
    doc = con.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
    rows = con.execute("SELECT * FROM documents WHERE chapter IS ? AND kind IN ('cts','solution')", (doc["chapter"],)).fetchall()
    if only_docs:
        rows = [d for d in con.execute("SELECT * FROM documents").fetchall() if d["id"] in only_docs]
    if not rows:
        return {"items": [], "reason": "no_cts"}
    await asyncio.gather(*[ensure_ocr(d["id"], 1, min(d["pages"], 30)) for d in rows])
    used = {(it.get("doc_id"), it.get("page"), it.get("label")) for r in con.execute(
        "SELECT data FROM practices WHERE doc_id=?", (doc_id,)) for it in json.loads(r["data"]).get("items", [])}
    ctx = []
    for d in rows:
        pages = con.execute("SELECT n, COALESCE(clean,text) t FROM pages WHERE doc_id=? AND n<=30 ORDER BY n", (d["id"],)).fetchall()
        ctx.append(f"=== {d['kind'].upper()} doc_id={d['id']} ({d['name']}) ===\n" +
                   "\n".join(f"[doc_id={d['id']} page={r['n']}] {r['t']}" for r in pages))
    prompt = (P.SYSTEM_PROMPT + f"\n\nThe student just learned: {concept} (chapter {doc['chapter']}).\n"
              "From the CTS pages below pick up to 3 questions that practise EXACTLY this concept, easiest first. "
              "Give doc_id and page of the question, its label (e.g. 'Q4'), the question text with $LaTeX$, format, "
              "options (as $...$) for mcq, the correct answer, a step solution, `misconceptions`, and `sympy_check` "
              "when closed-form. If a SOLUTION document is present take the answer from it (from_key=true, set "
              "solution_doc_id and solution_page); otherwise solve it yourself carefully (from_key=false). "
              f"Do not reuse: {sorted(map(str, used))[:20]}.\n\n" + "\n\n".join(ctx)[:60000])
    data = await llm.ask(prompt, schema=CTS_SCHEMA, model="balanced", timeout=420)
    items = [it for it in data.get("items", []) if (it.get("doc_id"), it.get("page"), it.get("label")) not in used][:3]
    for it in items:
        it["concept"] = concept
        it["image"] = {"doc_id": it["doc_id"], "page": it["page"]}
    for it in items:
        sc = it.get("sympy_check")
        if isinstance(sc, dict):
            it["verified"] = verify.check(sc.get("expr"), sc.get("expected"))
    if not items:
        return {"items": [], "reason": "none_found"}
    return _save_practice(con, doc_id, f"CTS · {concept}", items)


def mistakes(doc_id: int) -> dict:
    con = db()
    rows = [dict(r) for r in con.execute(
        "SELECT id,concept,question,student,tag,confidence,ts FROM mistakes WHERE doc_id=? ORDER BY ts DESC", (doc_id,))]
    by_tag: dict[str, int] = {}
    for r in rows:
        by_tag[r["tag"] or "Untagged"] = by_tag.get(r["tag"] or "Untagged", 0) + 1
    return {"items": rows, "by_tag": by_tag}


# ---------------- sheets that keep up with you ----------------
_updating: set[int] = set()
SHEET_UPDATE_SCHEMA = {"type": "object", "properties": {"markdown": {"type": "string"}}, "required": ["markdown"]}


async def update_sheet(sheet_id: int) -> bool:
    con = db()
    sh = con.execute("SELECT * FROM sheets WHERE id=?", (sheet_id,)).fetchone()
    if not sh or sheet_id in _updating:
        return False
    since = sh["updated"] or sh["ts"] or 0
    news = []
    for r in con.execute("SELECT data FROM lessons WHERE doc_id=? AND ts>? ORDER BY ts", (sh["doc_id"], since)):
        d = json.loads(r["data"])
        parts = [f"Concept: {d.get('concept')}"]
        for b in d.get("blocks", []):
            if b.get("type") == "equation" and b.get("latex"):
                parts.append("Formula: " + b["latex"] + (f" ({b['text']})" if b.get("text") else ""))
            if b.get("type") == "recap":
                parts.append("Recap: " + (b.get("text") or ""))
        news.append("\n".join(parts))
    new_m = [f"- [{r['tag']}] {r['concept']}: {r['question']}" for r in con.execute(
        "SELECT * FROM mistakes WHERE doc_id=? AND ts>?", (sh["doc_id"], since))]
    if not news and not (sh["kind"] == "mistakes" and new_m):
        return False
    _updating.add(sheet_id)
    try:
        prompt = (f"You maintain a student's {sh['kind']} document titled '{sh['title']}'. Below is its current Markdown "
                  "(the student may have edited it: keep their edits and structure). Merge in the NEW material in the "
                  "right sections, keep it compact, $LaTeX$ for maths, do not remove existing content (keep every "
                  "[[learn:...]] line). " + fmt.LEARN_RULE + " Return the full updated Markdown.\n\nCURRENT:\n" + sh["markdown"] + "\n\nNEW CONCEPTS:\n" + "\n\n".join(news) +
                  "\n\nNEW MISTAKES:\n" + "\n".join(new_m))
        out = await llm.ask(prompt, schema=SHEET_UPDATE_SCHEMA, model="balanced", timeout=420)
        if out.get("markdown"):
            con.execute("UPDATE sheets SET markdown=?, updated=? WHERE id=?", (fmt.clean(out["markdown"]), time.time(), sheet_id))
            con.commit()
            return True
    except Exception:
        return False
    finally:
        _updating.discard(sheet_id)
    return False


async def update_sheets_for_doc(doc_id: int) -> None:
    con = db()
    for r in con.execute("SELECT id FROM sheets WHERE doc_id=?", (doc_id,)).fetchall():
        await update_sheet(r["id"])


def updating_ids() -> list[int]:
    return sorted(_updating)


# ---------------- daily goal ----------------
GOAL_SCHEMA = {"type": "object", "properties": {
    "concepts": {"type": "integer"}, "cts": {"type": "integer"}, "review": {"type": "integer"},
    "summary": {"type": "string"}}, "required": ["concepts", "cts", "review", "summary"]}


def _today() -> str:
    return time.strftime("%Y-%m-%d")


async def set_goal(doc_id: int, text: str) -> dict:
    con = db()
    doc = con.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
    done = con.execute("SELECT COUNT(*) FROM lessons WHERE doc_id=?", (doc_id,)).fetchone()[0]
    prompt = (f"A JEE student sets today's study goal: \"{text}\". Chapter: {doc['chapter']} ({doc['pages']} pages, "
              f"{done} concepts taught so far; each concept covers ~4 pages). Convert it to measurable targets: "
              "concepts = new concepts to learn, cts = CTS practice questions to solve, review = warm-up/review "
              "questions. Use sensible defaults for anything unstated. `summary` = the goal in <= 10 words.")
    g = await llm.ask(prompt, schema=GOAL_SCHEMA, model="fast", timeout=120)
    con.execute("INSERT INTO goals(day,text,concepts,cts,review,summary) VALUES(?,?,?,?,?,?) "
                "ON CONFLICT(day) DO UPDATE SET text=?, concepts=?, cts=?, review=?, summary=?",
                (_today(), text, g["concepts"], g["cts"], g["review"], g["summary"],
                 text, g["concepts"], g["cts"], g["review"], g["summary"]))
    con.commit()
    return goal_status()


def goal_status() -> dict:
    con = db()
    g = con.execute("SELECT * FROM goals WHERE day=?", (_today(),)).fetchone()
    if not g:
        return {"goal": None}
    day_start = time.mktime(time.strptime(_today(), "%Y-%m-%d"))
    done = {k: 0 for k in ("concept_done", "cts_done", "review_done")}
    stamps = []
    for r in con.execute("SELECT kind, ts FROM events WHERE ts>=? ORDER BY ts", (day_start,)):
        done[r["kind"]] = done.get(r["kind"], 0) + 1
        if r["kind"] == "concept_done":
            stamps.append(r["ts"])
    gaps = [b - a for a, b in zip(stamps, stamps[1:]) if 120 < b - a < 3600]
    per_concept = (sorted(gaps)[len(gaps) // 2] / 60) if len(gaps) >= 2 else 14.0
    per = {"concepts": per_concept, "cts": 5.0, "review": 2.0}
    target = {"concepts": g["concepts"], "cts": g["cts"], "review": g["review"]}
    got = {"concepts": done["concept_done"], "cts": done["cts_done"], "review": done["review_done"]}
    left = {k: max(0, target[k] - got[k]) for k in target}
    minutes_left = round(sum(left[k] * per[k] for k in target))
    total_units = sum(target.values()) or 1
    frac = min(1.0, sum(min(got[k], target[k]) for k in target) / total_units)
    return {"goal": {"text": g["text"], "summary": g["summary"], "target": target, "done": got,
                     "minutes_left": minutes_left, "progress": frac, "per_concept_min": round(per_concept, 1)}}


# ---------------- chapters menu ----------------
def chapters() -> list[dict]:
    con = db()
    out = []
    for d in con.execute("SELECT * FROM documents WHERE kind='module' ORDER BY subject, chapter").fetchall():
        les = con.execute("SELECT MAX(end_page) mx, COUNT(*) n, MAX(ts) last FROM lessons WHERE doc_id=?", (d["id"],)).fetchone()
        mast = con.execute("SELECT AVG(p) a FROM skills WHERE doc_id=?", (d["id"],)).fetchone()["a"]
        out.append({"id": d["id"], "subject": d["subject"], "chapter": d["chapter"] or d["name"], "pages": d["pages"],
                    "concepts": les["n"], "progress": (les["mx"] or 0) / d["pages"], "last": les["last"],
                    "mastery": mast,
                    "mistakes": con.execute("SELECT COUNT(*) FROM mistakes WHERE doc_id=?", (d["id"],)).fetchone()[0],
                    "sheets": con.execute("SELECT COUNT(*) FROM sheets WHERE doc_id=?", (d["id"],)).fetchone()[0]})
    return out


async def reteach(lesson_id: int) -> dict:
    """Rebuild a lesson in place using the student's saved teaching style."""
    con = db()
    r = con.execute("SELECT * FROM lessons WHERE id=?", (lesson_id,)).fetchone()
    return await make_lesson(r["doc_id"], r["start_page"], r["end_page"] - r["start_page"] + 1, force=True,
                             style=get_style(con))
