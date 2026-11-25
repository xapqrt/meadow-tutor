"""Whole teacher turns through the real code path (only Gemini is faked): history, the taught-before-tested gate,
own-question checks, and what the model is shown."""
import asyncio
import json

from conftest import BINOMIAL
from app import ledger, teacher, tutor


def turn(fake_llm, text, meta, msg="hi", doc=BINOMIAL):
    fake_llm.reply = text + "\n\n```meta\n" + json.dumps(meta) + "\n```"
    async def go():
        return [e async for e in teacher.turn(doc, msg)]
    return asyncio.run(go())


def last_prompt(fake_llm):
    return next(p for p in reversed(fake_llm.prompts) if "TEACHING LEDGER" in p)


def todo_idea(db, concept=None):
    q = "SELECT id, name FROM ideas WHERE doc_id=? AND status='todo'" + (" AND concept=?" if concept else "") + " ORDER BY idx LIMIT 1"
    return db.execute(q, (BINOMIAL, concept) if concept else (BINOMIAL,)).fetchone()


def locked_question(db):
    return db.execute("SELECT n.qid FROM qneeds n JOIN ideas i ON i.id=n.idea_id JOIN questions q ON q.id=n.qid "
                      "WHERE i.status='todo' AND q.chapter_doc=? LIMIT 1", (BINOMIAL,)).fetchone()[0]


def ready_question(db):
    return db.execute("SELECT q.id FROM questions q WHERE q.chapter_doc=? AND EXISTS(SELECT 1 FROM qneeds n WHERE n.qid=q.id) "
                      "AND NOT EXISTS(SELECT 1 FROM qneeds n JOIN ideas i ON i.id=n.idea_id WHERE n.qid=q.id AND i.status='todo') "
                      "LIMIT 1", (BINOMIAL,)).fetchone()[0]


def test_student_message_and_reply_are_saved(fake_llm, db):
    before = db.execute("SELECT MAX(id) FROM messages").fetchone()[0]
    evs = turn(fake_llm, "Nice. ==Key== point.", {"move": "chat"}, msg="what is nCr?")
    rows = db.execute("SELECT role, text, kind FROM messages WHERE id>? ORDER BY id", (before,)).fetchall()
    assert [r["role"] for r in rows] == ["student", "tutor"]
    assert rows[0]["text"] == "what is nCr?" and rows[1]["text"].startswith("Nice.")
    assert any(e["t"] == "meta" for e in evs) and evs[-1]["t"] == "done"


def test_history_reaches_the_model(fake_llm):
    turn(fake_llm, "First reply about pascal.", {"move": "chat"}, msg="remember the word PINEAPPLE")
    turn(fake_llm, "Second.", {"move": "chat"}, msg="what word did I say?")
    assert "PINEAPPLE" in fake_llm.prompts[-1]


def test_model_sees_ledger_and_ready_locked_bank(fake_llm):
    turn(fake_llm, "ok", {"move": "chat"})
    p = last_prompt(fake_llm)
    assert "[ ] not taught" in p and ("READY" in p or "LOCKED" in p)
    assert "TAUGHT BEFORE TESTED" in p and "0. If you are about to ask a question" in p


def test_locked_cts_question_is_held_back(fake_llm, db):
    qid = locked_question(db)
    evs = turn(fake_llm, "Try this one!", {"move": "practice", "show_question": qid})
    assert not any(e["t"] == "cts" for e in evs)
    note = next(e for e in evs if e["t"] == "note")
    assert "Held back" in note["text"]
    # and the next turn is told to teach the missing idea first
    turn(fake_llm, "ok", {"move": "chat"})
    assert "LEDGER BLOCK" in last_prompt(fake_llm) and str(qid) in last_prompt(fake_llm)
    turn(fake_llm, "ok", {"move": "chat"})
    assert "LEDGER BLOCK" not in last_prompt(fake_llm)       # said once, not forever


def test_ready_cts_question_is_shown(fake_llm, db):
    qid = ready_question(db)
    evs = turn(fake_llm, "Here it is.", {"move": "practice", "show_question": qid})
    cts = next(e for e in evs if e["t"] == "cts")
    assert cts["practice"]["items"][0]["image"]["page"] > 0


def test_teaching_the_missing_idea_in_the_same_turn_unlocks_it(fake_llm, db):
    qid = locked_question(db)
    ids = [m["id"] for m in ledger.missing_for(qid)]
    evs = turn(fake_llm, "Let me teach it, then the question.", {"move": "explain", "taught": [f"#{i}" for i in ids], "show_question": qid})
    assert any(e["t"] == "cts" for e in evs)
    assert ledger.missing_for(qid) == []
    assert any(e["t"] == "status" and "Ledger: taught" in e["text"] for e in evs)


def test_own_question_on_untaught_idea_is_flagged(fake_llm, db):
    i = todo_idea(db)
    evs = turn(fake_llm, "What is 5C2?", {"move": "question", "expect": {"question": "5C2?", "answer": "10", "needs": [i["id"]]}})
    assert any(e["t"] == "note" and i["name"] in e["text"] for e in evs)


def test_own_question_on_taught_idea_is_fine(fake_llm, db):
    i = db.execute("SELECT id FROM ideas WHERE doc_id=? AND status!='todo' LIMIT 1", (BINOMIAL,)).fetchone()
    evs = turn(fake_llm, "What is 5C2?", {"move": "question", "expect": {"question": "5C2?", "answer": "10", "needs": [i["id"]]}})
    assert not any(e["t"] == "note" for e in evs)


def test_garbage_meta_does_not_break_a_turn(fake_llm):
    for meta in [{"taught": "not a list", "show_question": "abc", "expect": "x"}, {"taught": [None, {}], "checked": 5},
                 {"show_question": 99999999}]:
        evs = turn(fake_llm, "ok", meta)
        assert evs[-1]["t"] == "done"


def test_reply_without_meta_still_saved(fake_llm, db):
    fake_llm.reply = "Just prose, the model forgot the meta block."
    async def go():
        return [e async for e in teacher.turn(BINOMIAL, "hello")]
    evs = asyncio.run(go())
    assert evs[-1]["t"] == "done"
    assert db.execute("SELECT text FROM messages WHERE doc_id=? ORDER BY id DESC LIMIT 1", (BINOMIAL,)).fetchone()[0].startswith("Just prose")


def test_a_lesson_only_reviews_its_own_chapter(fake_llm, db, fresh_chapter):
    """Regression: a Physics lesson opened with a Binomial warm-up because one due card from another chapter was mixed in."""
    import time as _t
    db.execute("INSERT INTO reviews(doc_id,concept,prompt,due,card) VALUES(?,?,?,?,NULL)", (BINOMIAL, "Binomial", "OTHER-CHAPTER-CARD", _t.time() - 60))
    db.commit()
    turn(fake_llm, "ok", {"move": "chat"}, doc=fresh_chapter["mod"])
    assert "OTHER-CHAPTER-CARD" not in fake_llm.prompts[-1]
    assert "never warm up, review or practise with another chapter" in fake_llm.prompts[-1]


def test_teacher_is_told_to_teach_before_it_asks(fake_llm, db, fresh_chapter):
    """Regression: it opened chapters with a question and quizzed before explaining any theory."""
    turn(fake_llm, "ok", {"move": "chat"}, msg="__start__", doc=fresh_chapter["mod"])
    p = fake_llm.prompts[-1]
    assert "TEACH FIRST, THEN CHECK" in p and "Never quiz first" in p
    assert "Do not ask them any question in this turn" in p and "ask them something" not in p
