"""Any subject, taught the same way: a non-JEE chapter gets a teacher of that subject, with no JEE wording."""
import asyncio
import json
import os

from app import profile, teacher
from conftest import BINOMIAL


def os_chapter(db):
    d = db.execute("INSERT INTO documents(sha,name,path,kind,subject,chapter,pages) VALUES(?,?,?,?,?,?,?)",
                   (os.urandom(8).hex(), "os module.pdf", "/x.pdf", "module", "Operating Systems", "Process Scheduling", 2)).lastrowid
    for n in (1, 2):
        db.execute("INSERT INTO pages(doc_id,n,text,clean) VALUES(?,?,?,?)", (d, n, "t", "Round robin gives each process a time slice."))
    db.commit()
    return d


def test_defaults():
    assert profile.default_goal("Physics") == "jee" and profile.default_goal("maths") == "jee"
    assert profile.default_goal("Operating Systems") == "general" and profile.default_goal(None) == "general"


def test_adapt_rewrites_only_general_chapters(db):
    d = os_chapter(db)
    src = teacher.TEACHER + " traps JEE likes to set. No CTS sheet; make up JEE-style questions. Aim for JEE Main."
    out = profile.adapt(src, d)
    assert out.startswith("You are a world-class teacher of Operating Systems")
    assert "JEE" not in out
    assert profile.adapt(src, BINOMIAL) == src  # JEE chapters are untouched


def test_a_lesson_on_any_subject_has_no_jee_in_its_prompt(fake_llm, db, monkeypatch):
    d = os_chapter(db)
    seen = []
    real = teacher.llm.stream

    async def spy(prompt, **kw):  # llm.stream adapts inside; capture what actually goes to Gemini
        from app import profile as p
        seen.append(p.adapt_current(prompt))
        async for x in real(prompt, **kw):
            yield x
    monkeypatch.setattr(teacher.llm, "stream", spy)
    fake_llm.reply = 'Hi.\n\n```meta\n{"move":"explain"}\n```'

    async def go():
        return [e async for e in teacher.turn(d, "__start__")]
    asyncio.run(go())
    assert "teacher of Operating Systems" in seen[-1] and "JEE" not in seen[-1]


def test_upload_records_goal_and_library_lists_it(db):
    from fastapi.testclient import TestClient
    from app.main import app
    c = TestClient(app)
    d = os_chapter(db)
    c.post(f"/api/doc/{d}/move", json={"chapter": "Process Scheduling", "subject": "Operating Systems", "goal": "general"})
    row = next(x for x in c.get("/api/library").json() if x["id"] == d)
    assert row["goal"] == "general"
    assert next(x for x in c.get("/api/library").json() if x["id"] == BINOMIAL)["goal"] == "jee"
