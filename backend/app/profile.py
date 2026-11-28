"""What a chapter is FOR, so the same teacher works for any subject.

goal 'jee'     - Maths / Physics / Chemistry for JEE Main + Advanced (the original prompts, unchanged)
goal 'general' - anything else: AI, operating systems, economics, a university course... The teacher becomes "a
                 world-class teacher of <subject>"; JEE-only wording (JEE marking, JEE traps, JEE Advanced levels) is
                 rewritten into neutral teaching language. Everything else (concept map, teach before test, review,
                 question cards, visuals) works the same.

The chapter in play is held in a context variable (set when a lesson turn or a background build starts), and
llm.ask / llm.stream adapt every prompt for it, so individual prompts need no changes.
"""
from __future__ import annotations

import contextvars
import re

from . import library

JEE_SUBJECTS = {"maths", "mathematics", "physics", "chemistry"}
current: contextvars.ContextVar[int | None] = contextvars.ContextVar("current_doc", default=None)


def _init(con) -> None:
    try:
        con.execute("ALTER TABLE documents ADD COLUMN goal TEXT")
    except Exception:
        pass


def db():
    return library.db_init("profile", _init)


def default_goal(subject: str | None) -> str:
    return "jee" if (subject or "").strip().lower() in JEE_SUBJECTS else "general"


def info(doc_id: int | None) -> dict:
    if not doc_id:
        return {"goal": "jee", "subject": None}
    r = db().execute("SELECT goal, subject FROM documents WHERE id=?", (doc_id,)).fetchone()
    if not r:
        return {"goal": "jee", "subject": None}
    return {"goal": r["goal"] or default_goal(r["subject"]), "subject": r["subject"]}


def set_goal(doc_id: int, goal: str | None) -> None:
    if goal not in ("jee", "general"):
        return
    con = db()
    con.execute("UPDATE documents SET goal=? WHERE id=?", (goal, doc_id))
    con.commit()


# JEE-specific wording -> neutral teaching language, for 'general' chapters ({s} = the subject)
_REPL = [
    ("a world-class JEE teacher (Physics, Chemistry, Maths)", "a world-class teacher of {s}"),
    ("(equally for Physics, Chemistry and Maths)", "(for {s})"),
    ("JEE shortcuts", "shortcuts and rules of thumb"),
    ("traps JEE likes to set", "classic traps and misconceptions"),
    ("multi-concept JEE Advanced", "multi-idea, advanced"),
    ("(JEE Advanced multi-correct)", "(multi-correct)"),
    ("(JEE Main numerical, keypad)", "(numerical answer, keypad)"),
    ("JEE Advanced marking", "partial-credit marking"),
    ("JEE coaching module", "course material"),
    ("JEE Main + Advanced", "{s}"),
    ("JEE Main/Advanced", "exams in {s}"),
    ("JEE-style", "exam-style"),
    ("JEE Advanced", "advanced"),
    ("JEE Main", "core"),
    ("JEE student", "student"),
    ("JEE teacher", "teacher"),
    ("JEE course", "course"),
    ("JEE chapter", "chapter"),
]


def adapt(text: str, doc_id: int | None) -> str:
    p = info(doc_id)
    if p["goal"] == "jee":
        return text
    s = p["subject"] or "this subject"
    for a, b in _REPL:
        text = text.replace(a, b.format(s=s))
    return re.sub(r"\bJEE\b[\s-]*", "", text)


def adapt_current(text: str) -> str:
    d = current.get()
    return adapt(text, d) if d else text
