"""Each chapter's own notation and answer style ("write binomial coefficients as {}^nC_r", "give SI units, 2
significant figures", "write reactions with states"). Prompts read this instead of examples hardcoded for one
chapter, so a Physics or Chemistry chapter is taught in its own language. The agent writes it while planning the
chapter; if it is missing, the chat model writes it once from the chapter map.
"""
from __future__ import annotations

import time

from . import library, curriculum, llm

SCHEMA = "CREATE TABLE IF NOT EXISTS chapter_style(doc_id INTEGER PRIMARY KEY, text TEXT, ts REAL);"


def db():
    return library.db_init("style", lambda con: con.executescript(SCHEMA), curriculum.db)


def get(doc_id: int) -> str:
    r = db().execute("SELECT text FROM chapter_style WHERE doc_id=?", (doc_id,)).fetchone()
    return r["text"] if r else ""


def put(doc_id: int, text: str) -> None:
    con = db()
    con.execute("INSERT OR REPLACE INTO chapter_style(doc_id,text,ts) VALUES(?,?,?)", (doc_id, text.strip()[:1500], time.time()))
    con.commit()


async def ensure(doc_id: int) -> str:
    """The chapter's style guide, written once if missing."""
    if (t := get(doc_id)):
        return t
    con = db()
    doc = con.execute("SELECT subject, chapter FROM documents WHERE id=?", (doc_id,)).fetchone()
    if not doc:
        return ""
    names = [c["name"] for c in curriculum.concept_map(doc_id)][:25]
    try:
        t = await llm.ask(f"Write a short notation and answer-style guide (4-8 bullet lines) for teaching the JEE chapter "
                          f"{doc['subject']} / {doc['chapter']} (concepts: {', '.join(names) or 'unknown yet'}): the standard "
                          "notation to use in $LaTeX$, how final answers should be written (units, exact vs decimal, sign "
                          "conventions), and 2-3 notation traps students fall into. Plain text bullets only.",
                          model="fast", timeout=120)
    except llm.LLMError:
        return ""
    if isinstance(t, str) and t.strip():
        put(doc_id, t)
        return t.strip()
    return ""


def block(doc_id: int) -> str:
    """For prompts: the guide, or nothing."""
    t = get(doc_id)
    return f"\nCHAPTER STYLE (notation and answer format for this chapter):\n{t}\n" if t else ""
