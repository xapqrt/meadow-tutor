"""Studio (NotebookLM-style): ask for anything, get a ready study artifact built from your sources."""
from __future__ import annotations

import json
import time

from . import fmt, llm, sources, teacher, tutor

KINDS = {
    "guide": "a study guide: big ideas in order, key formulas, worked mini-examples, common traps, and a 5-question self-check",
    "formula": "a formula sheet: every formula and identity, grouped by topic, with when-to-use notes and traps",
    "mindmap": "a mind map of the chapter",
    "flashcards": "flashcards for active recall",
    "quiz": "a short interactive quiz",
    "custom": "exactly what the student asks for",
}

SCHEMAS = {
    "flashcards": {"type": "object", "properties": {"title": {"type": "string"}, "cards": {"type": "array", "items": {
        "type": "object", "properties": {"front": {"type": "string"}, "back": {"type": "string"}}, "required": ["front", "back"]}}},
        "required": ["title", "cards"]},
    "quiz": {"type": "object", "properties": {"title": {"type": "string"}, "questions": {"type": "array", "items": {
        "type": "object", "properties": {"q": {"type": "string"}, "options": {"type": "array", "items": {"type": "string"}},
                                         "answer": {"type": "integer"}, "explain": {"type": "string"}},
        "required": ["q", "options", "answer", "explain"]}}}, "required": ["title", "questions"]},
    "mindmap": {"type": "object", "properties": {"title": {"type": "string"}, "root": {"type": "object"}}, "required": ["title", "root"]},
}
DOC_SCHEMA = {"type": "object", "properties": {"title": {"type": "string"}, "markdown": {"type": "string"}}, "required": ["title", "markdown"]}

SHAPES = {
    "flashcards": "10-16 cards. front: a crisp question or cue ($LaTeX$ ok); back: the answer in one or two lines.",
    "quiz": "6-8 JEE-style MCQs, easy to hard, 4 options each, `answer` = index of the correct option, `explain` = why "
            "(name the trap behind wrong options). Use $LaTeX$.",
    "mindmap": "root = {label, children:[{label, note, children:[...]}]} up to 3 levels deep, 4-7 branches, short labels "
               "($LaTeX$ ok), `note` = one line.",
}


async def make(doc_id: int, kind: str, request: str = "") -> dict:
    from . import profile
    profile.current.set(doc_id)
    con = teacher.db()
    doc = con.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
    cfg = teacher.settings()
    topics = [t["concept"] for t in teacher.covered(doc_id)]
    hits = sources.search(doc_id, f"{request} {doc['chapter']} {' '.join(topics)}", k=5)
    read = con.execute("SELECT n, clean FROM pages WHERE doc_id=? AND clean IS NOT NULL ORDER BY n", (doc_id,)).fetchall()
    module = "\n".join(f"[[{doc_id}:{r['n']}]] {r['clean']}" for r in read)[:12000]
    extra = "\n\n".join(f"[[{h['doc_id']}:{h['page']}]] {h['name']}: {h['text']}" for h in hits)[:7000]
    diary = con.execute("SELECT text FROM diary WHERE doc_id=?", (doc_id,)).fetchone()
    prompt = (f"You build study material for a JEE student. Chapter: {doc['subject']} / {doc['chapter']}.\n"
              f"Make {KINDS.get(kind, KINDS['custom'])}." + (f" The student asked: \"{request}\"." if request else "") +
              f"\n{teacher.settings_text(cfg)}\nWhat they have studied so far: {', '.join(topics) or 'just started'}."
              + (f"\nTeacher's notes on the student: {diary['text']}" if diary else "") +
              f"\n{SHAPES.get(kind, 'Markdown with ## headings, $LaTeX$ maths, compact bullets/tables; cite pages as [[doc:page]]. ' + fmt.LEARN_RULE)}"
              "\nUse ONLY the source material below (re-explained clearly); correct obvious OCR errors.\n\n"
              f"MODULE:\n{module}\n\nOTHER SOURCES:\n{extra}")
    data = await llm.ask(prompt, schema=SCHEMAS.get(kind, DOC_SCHEMA), model=cfg.get("speed", "fast"), timeout=420)
    title = data.get("title") or KINDS.get(kind, "Notes").split(":")[0].capitalize()
    body = fmt.clean(data.get("markdown") or "") if kind not in SCHEMAS else json.dumps(data)  # JSON kinds are left as they are
    cur = con.execute("INSERT INTO sheets(doc_id,title,markdown,kind,updated) VALUES(?,?,?,?,?)",
                      (doc_id, title, body, kind, time.time()))
    con.commit()
    return {"id": cur.lastrowid, "title": title, "kind": kind}


def stats() -> dict:
    """Streak = consecutive days (ending today or yesterday) with any study activity."""
    con = tutor.db()
    days = {r[0] for r in con.execute("SELECT date(ts,'unixepoch','localtime') FROM messages WHERE role='student'")}
    streak, d = 0, time.time()
    if time.strftime("%Y-%m-%d", time.localtime(d)) not in days:
        d -= 86400
    while time.strftime("%Y-%m-%d", time.localtime(d)) in days:
        streak += 1
        d -= 86400
    today = time.strftime("%Y-%m-%d")
    right = con.execute("SELECT COUNT(*) FROM events WHERE kind IN ('answer_right','cts_done','review_done','concept_done') "
                        "AND date(ts,'unixepoch','localtime')=?", (today,)).fetchone()[0]
    return {"streak": streak, "today": right}
