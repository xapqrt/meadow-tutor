"""Timed exam mode: mixed questions from your CTS banks, JEE marking (+4 / -1 / 0), every miss fed to review."""
from __future__ import annotations

import json
import random
import time

from . import library, curriculum, llm, teacher, verify

SCHEMA = """
CREATE TABLE IF NOT EXISTS exams(id INTEGER PRIMARY KEY, data TEXT, started REAL, finished REAL, score INTEGER, max INTEGER);
"""

KEY_SCHEMA = {"type": "object", "properties": {"keys": {"type": "array", "items": {"type": "object", "properties": {
    "id": {"type": "integer"}, "format": {"type": "string", "enum": ["mcq", "integer", "numeric"]},
    "answer": {"type": "string"}, "sympy": {"type": "string"}, "explain": {"type": "string"}},
    "required": ["id", "format", "answer", "explain"]}}}, "required": ["keys"]}


def _init_exam(con):
    teacher.db()
    con.executescript(SCHEMA)
    for stmt in ("ALTER TABLE questions ADD COLUMN answer TEXT", "ALTER TABLE questions ADD COLUMN fmt TEXT",
                 "ALTER TABLE questions ADD COLUMN explain TEXT", "ALTER TABLE questions ADD COLUMN verified INTEGER"):
        try:
            con.execute(stmt)
        except Exception:
            pass


def db():
    return library.db_init("exam", _init_exam, curriculum.db)


async def _ensure_keys(con, qs: list[dict]) -> None:
    """Answer keys come from the student's solutions PDF where possible, else solved carefully; SymPy re-checks."""
    todo = [q for q in qs if not q.get("answer")]
    for i in range(0, len(todo), 6):
        part = todo[i:i + 6]
        ctx = "\n\n".join(f"QUESTION id {q['id']} ({q['label']}): {q['text']}\nOPTIONS: {q['options']}\n"
                          f"SOLUTIONS PDF EXCERPT: {curriculum.solution_text(q)[:1500]}" for q in part)
        prompt = ("Give the answer key for each JEE question. Prefer the student's solutions excerpt when it covers the "
                  "question; otherwise solve it carefully. format: mcq (answer = the option letter A/B/C/D), integer or "
                  "numeric (answer = the value). sympy = the answer as a SymPy expression for numeric ones. explain = "
                  "a 2-4 line solution with $LaTeX$.\n\n" + ctx)
        data = await llm.ask(prompt, schema=KEY_SCHEMA, model="balanced", timeout=420)
        for k in data.get("keys", []):
            ok = None
            if k.get("format") != "mcq" and k.get("sympy"):
                ok = verify.check(k["sympy"], k["answer"])
            con.execute("UPDATE questions SET answer=?, fmt=?, explain=?, verified=? WHERE id=?",
                        (k["answer"], k["format"], k.get("explain", ""), None if ok is None else int(ok), k["id"]))
        con.commit()


async def create(doc_ids: list[int], n: int = 10, minutes: int = 20) -> dict:
    con = db()
    pool = []
    for d in doc_ids:
        weak = {r["concept"]: r["p"] for r in con.execute("SELECT concept, p FROM skills WHERE doc_id=?", (d,))}
        for q in con.execute("SELECT * FROM questions WHERE chapter_doc=?", (d,)).fetchall():
            q = {**dict(q), "options": json.loads(q["options"] or "[]")}
            q["w"] = 2.0 - weak.get(q["concept"], 0.5) + (0.3 if q["difficulty"] == 2 else 0)  # weaker concepts first
            pool.append(q)
    if not pool:
        return {"error": "No CTS questions indexed yet. Add a CTS or workbook PDF to a chapter first."}
    random.shuffle(pool)
    pool.sort(key=lambda q: -q["w"])
    picked = pool[: n * 2][:n]
    random.shuffle(picked)
    await _ensure_keys(con, picked)
    fresh = {r["id"]: dict(r) for r in con.execute(
        f"SELECT * FROM questions WHERE id IN ({','.join(str(q['id']) for q in picked)})")}
    qs = [{"id": q["id"], "doc_id": q["doc_id"], "chapter_doc": q["chapter_doc"], "page": q["page"], "label": q["label"],
           "text": q["text"], "options": q["options"], "format": fresh[q["id"]].get("fmt") or ("mcq" if q["options"] else "numeric"),
           "concept": q["concept"]} for q in picked]
    cur = con.execute("INSERT INTO exams(data, started, max) VALUES(?,?,?)",
                      (json.dumps({"questions": qs, "minutes": minutes}), time.time(), 4 * len(qs)))
    con.commit()
    return {"id": cur.lastrowid, "minutes": minutes, "questions": qs}


def submit(exam_id: int, answers: dict[str, str], times: dict[str, float]) -> dict:
    con = db()
    ex = con.execute("SELECT * FROM exams WHERE id=?", (exam_id,)).fetchone()
    qs = json.loads(ex["data"])["questions"]
    results, score = [], 0
    now = time.time()
    for q in qs:
        key = con.execute("SELECT answer, fmt, explain, verified FROM questions WHERE id=?", (q["id"],)).fetchone()
        given = (answers.get(str(q["id"])) or "").strip()
        right = None
        if given:
            if (key["fmt"] or q["format"]) == "mcq":
                want = {c for c in (key["answer"] or "").upper() if c in "ABCD"}
                got = {c for c in given.upper() if c in "ABCD"}
                right = bool(got) and got == want  # multi-correct needs exactly the right set
            else:
                r = verify.check(given, key["answer"] or "")
                right = r if r is not None else given.replace(" ", "") == (key["answer"] or "").replace(" ", "")
        pts = 0 if right is None else (4 if right else -1)
        score += pts
        if right is False or right is None:
            con.execute("INSERT INTO mistakes(doc_id,concept,question,student,tag,confidence) VALUES(?,?,?,?,?,?)",
                        (q["chapter_doc"], q["concept"], q["text"], given or "(skipped)", "Exam", ""))
            teacher.add_review(con, q["chapter_doc"], q["concept"], f"{q['label']}: {q['text'][:300]}", False)
        else:
            con.execute("INSERT INTO events(doc_id,kind) VALUES(?,?)", (q["chapter_doc"], "cts_done"))
        if q["concept"]:
            con.commit()
            curriculum.record_answer(q["chapter_doc"], q["concept"], bool(right), True, False) if right is not None else None
        results.append({**q, "given": given, "answer": key["answer"], "explain": key["explain"], "right": right,
                        "points": pts, "seconds": times.get(str(q["id"]))})
    con.execute("UPDATE exams SET finished=?, score=? WHERE id=?", (now, score, exam_id))
    con.commit()
    return {"id": exam_id, "score": score, "max": ex["max"], "results": results}
