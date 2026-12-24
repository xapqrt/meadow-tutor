"""Spaced review of ideas (FSRS): cards appear when ideas are taught, survive replans, ask fresh questions, rate
answers in four grades, and lessons count as reviews."""
import asyncio
import json
import time

import pytest

from app import builders, ledger, review
from app.main import app  # noqa: F401  (importing the server runs its startup card sync; do it before any test)
from conftest import BINOMIAL
from test_turn import todo_idea, turn


def run(c):
    return asyncio.run(c)


@pytest.fixture
def quiet(db):
    """Nothing else due, so each test controls exactly what is due."""
    ids = [r["id"] for r in db.execute("SELECT id FROM reviews")]
    db.execute("UPDATE reviews SET due=due+1e9")
    db.commit()
    yield
    db.executemany("UPDATE reviews SET due=due-1e9 WHERE id=?", [(i,) for i in ids])
    db.commit()


def card_for(db, doc, name):
    return db.execute("SELECT * FROM reviews WHERE doc_id=? AND lower(idea)=lower(?)", (doc, name)).fetchone()


def make_due(db, rid):
    db.execute("UPDATE reviews SET due=? WHERE id=?", (time.time() - 60, rid))
    db.commit()


def new_idea(db, ch, name, status="todo"):
    i = db.execute("INSERT INTO ideas(doc_id,concept,idx,name,statement,status,ts) VALUES(?,?,0,?,?,?,?)",
                   (ch["mod"], "Alpha", name, f"{name} statement", status, time.time())).lastrowid
    db.commit()
    return i


def test_teaching_an_idea_creates_one_card(db, fresh_chapter):
    ch = fresh_chapter
    a = new_idea(db, ch, "Card idea")
    assert card_for(db, ch["mod"], "Card idea") is None
    ledger.mark(ch["mod"], [a], "taught")
    c = card_for(db, ch["mod"], "Card idea")
    assert c and c["due"] > time.time() and "Card idea statement" in c["prompt"]
    ledger.mark(ch["mod"], [a], "checked")  # upgrading does not add a second card
    assert db.execute("SELECT COUNT(*) FROM reviews WHERE doc_id=? AND idea='Card idea'", (ch["mod"],)).fetchone()[0] == 1


def test_an_idea_already_used_well_comes_back_later_than_one_just_taught(db, fresh_chapter):
    ch = fresh_chapter
    a, b = new_idea(db, ch, "Just taught"), new_idea(db, ch, "Used well")
    review.add_ideas(ch["mod"], [a], "taught")
    review.add_ideas(ch["mod"], [b], "checked")
    assert card_for(db, ch["mod"], "Used well")["due"] > card_for(db, ch["mod"], "Just taught")["due"]


def test_sync_gives_old_taught_ideas_cards_once(db, fresh_chapter):
    ch = fresh_chapter
    new_idea(db, ch, "Old taught", "taught")
    new_idea(db, ch, "Never taught")
    assert review.sync(ch["mod"]) == 1 and review.sync(ch["mod"]) == 0
    assert card_for(db, ch["mod"], "Old taught") and not card_for(db, ch["mod"], "Never taught")


def test_cards_survive_a_replan(fake_llm, db, fresh_chapter):
    from test_builders import good_plan
    ch = fresh_chapter
    a = new_idea(db, ch, "Alpha definition")
    ledger.mark(ch["mod"], [a], "taught")
    fake_llm.agent_out = {"plan.json": good_plan(ch)}
    assert run(builders.plan(ch["mod"]))
    c = card_for(db, ch["mod"], "Alpha definition")
    idea = review._idea(review.db(), dict(c))
    assert idea and idea["statement"].endswith("counts choices")  # linked to the replanned idea (new statement)


def test_rating_rules():
    assert review.rating_for(False, False, 5) == "again"
    assert review.rating_for(True, True, 5) == "hard"
    assert review.rating_for(True, False, 10) == "easy"
    assert review.rating_for(True, False, 90) == "good"


def test_ratings_space_cards_differently(db, fresh_chapter, monkeypatch):
    from fsrs import Scheduler
    monkeypatch.setattr(review.teacher, "_FSRS", Scheduler(desired_retention=0.88, learning_steps=(), relearning_steps=(), enable_fuzzing=False))
    ch = fresh_chapter
    days = {}
    for r in ("again", "hard", "good", "easy"):
        i = new_idea(db, ch, f"rate {r}")
        db.execute("UPDATE ideas SET ts=? WHERE id=?", (time.time() - 86400, i))
        db.commit()
        review.add_ideas(ch["mod"], [i], "checked")
        days[r] = review.rate(review.db(), card_for(db, ch["mod"], f"rate {r}")["id"], r)
    assert days["again"] < days["hard"] < days["good"] < days["easy"]


def test_review_session_fresh_question_then_grading(fake_llm, db, fresh_chapter, quiet):
    ch = fresh_chapter
    i = new_idea(db, ch, "Session idea", "taught")
    review.add_ideas(ch["mod"], [i], "taught")
    rid = card_for(db, ch["mod"], "Session idea")["id"]
    make_due(db, rid)
    fake_llm.json = [{"question": "What is $nC_1$?", "answer": "n", "hint": "choose one", "solution": "n ways"}]
    q = run(review.next_card())
    assert q["id"] == rid and q["question"] == "What is ${}^{n}C_1$?" and q["idea"] == "Session idea"
    assert "Session idea statement" in fake_llm.prompts[-1] and "NEW question" in fake_llm.prompts[-1]
    assert run(review.next_card())["question"] == q["question"]  # cached: reopening costs no model call
    fake_llm.json = [{"correct": True, "feedback": "Yes!"}]
    out = run(review.answer(rid, "n", seconds=60))
    assert out["correct"] and out["rating"] == "good" and out["days"] > 0 and out["remaining"] == 0
    c = card_for(db, ch["mod"], "Session idea")
    assert c["qcache"] is None and c["reps"] >= 1  # next time: a new question
    assert run(review.next_card())["done"] is True


def test_giving_up_needs_no_model_and_is_saved_as_a_mistake(fake_llm, db, fresh_chapter, quiet):
    ch = fresh_chapter
    i = new_idea(db, ch, "Forgotten idea", "taught")
    review.add_ideas(ch["mod"], [i], "taught")
    rid = card_for(db, ch["mod"], "Forgotten idea")["id"]
    make_due(db, rid)
    fake_llm.json = [{"question": "Q?", "answer": "A", "hint": "h", "solution": "s"}]
    run(review.next_card())
    n = len(fake_llm.prompts)
    out = run(review.answer(rid, "", gave_up=True))
    assert len(fake_llm.prompts) == n and out["rating"] == "again" and out["answer"] == "A"
    assert db.execute("SELECT tag FROM mistakes WHERE doc_id=? ORDER BY id DESC", (ch["mod"],)).fetchone()["tag"] == "forgot"


def test_interleaves_chapters(fake_llm, db, fresh_chapter, quiet):
    ch = fresh_chapter
    a, b = new_idea(db, ch, "Here one", "taught"), new_idea(db, ch, "Here two", "taught")
    review.add_ideas(ch["mod"], [a, b], "taught")
    ra, rb = card_for(db, ch["mod"], "Here one")["id"], card_for(db, ch["mod"], "Here two")["id"]
    other = db.execute("INSERT INTO reviews(doc_id,concept,prompt,due,card) VALUES(?,?,?,?,NULL)",
                       (BINOMIAL, "X", "other chapter point", time.time() - 10)).lastrowid
    make_due(db, ra); make_due(db, rb)
    db.execute("UPDATE reviews SET due=? WHERE id=?", (time.time() - 5, other)); db.commit()
    fake_llm.json = [lambda p: {"question": p[-30:], "answer": "a", "hint": "h", "solution": "s"}] * 3
    first = run(review.next_card(last_doc=ch["mod"]))
    assert first["id"] == other  # after this chapter, the other chapter comes first even though it is less overdue


def test_teacher_reports_ratings_and_lessons_count(fake_llm, db, quiet):
    i = todo_idea(db)
    ledger.mark(BINOMIAL, [i["id"]], "taught")
    rid = card_for(db, BINOMIAL, i["name"])["id"]
    make_due(db, rid)
    turn(fake_llm, "ok", {"move": "chat"})
    assert f"id {rid}" in fake_llm.prompts[-1] and "IDEA" in fake_llm.prompts[-1]  # the teacher sees it as due
    before = card_for(db, BINOMIAL, i["name"])["due"]
    turn(fake_llm, "Well used.", {"move": "chat", "checked": [i["id"]]})  # used it right in the lesson
    assert card_for(db, BINOMIAL, i["name"])["due"] > before
    make_due(db, rid)
    turn(fake_llm, "Close.", {"move": "review", "reviewed": [{"id": rid, "rating": "hard"}, {"id": "junk"}, True, 99999999]})
    assert card_for(db, BINOMIAL, i["name"])["due"] > time.time()


def test_endpoints(fake_llm, quiet):
    from fastapi.testclient import TestClient
    c = TestClient(app)
    assert c.get("/api/review").json()["total"] == 0
    assert c.post("/api/review/next", json={}).json()["done"] is True
    assert c.post("/api/review/99999999/answer", json={"answer": "x"}).status_code == 404


def test_two_requests_for_one_card_share_one_model_call(db, fresh_chapter, quiet, monkeypatch):
    from app import llm
    ch = fresh_chapter
    i = new_idea(db, ch, "Shared idea", "taught")
    review.add_ideas(ch["mod"], [i], "taught")
    make_due(db, card_for(db, ch["mod"], "Shared idea")["id"])
    calls = []

    async def slow_ask(prompt, **kw):
        calls.append(prompt)
        await asyncio.sleep(0.2)
        return {"question": "Q?", "answer": "A", "hint": "h", "solution": "s"}
    monkeypatch.setattr(llm, "ask", slow_ask)

    async def both():
        return await asyncio.gather(review.next_card(), review.next_card())
    a, b = run(both())
    assert a["question"] == b["question"] == "Q?" and len(calls) == 1


def test_desk_load_prepares_due_questions(fake_llm, db, fresh_chapter, quiet):
    ch = fresh_chapter
    i = new_idea(db, ch, "Ready idea", "taught")
    review.add_ideas(ch["mod"], [i], "taught")
    rid = card_for(db, ch["mod"], "Ready idea")["id"]
    make_due(db, rid)
    fake_llm.json = [{"question": "Prepared?", "answer": "A", "hint": "h", "solution": "s"}]
    run(review.prepare())
    assert json.loads(card_for(db, ch["mod"], "Ready idea")["qcache"])["question"] == "Prepared?"
    n = len(fake_llm.prompts)
    assert run(review.next_card())["question"] == "Prepared?" and len(fake_llm.prompts) == n  # instant: no model call


def _due_card(db, ch, name):
    i = new_idea(db, ch, name, "taught")
    review.add_ideas(ch["mod"], [i], "taught")
    rid = card_for(db, ch["mod"], name)["id"]
    make_due(db, rid)
    return rid


def test_a_wrong_answer_key_is_caught_by_sympy_and_rewritten(fake_llm, db, fresh_chapter, quiet):
    ch = fresh_chapter
    rid = _due_card(db, ch, "Keyed idea")
    fake_llm.json = [
        {"question": "Find ${}^{6}C_{2}$", "answer": "16", "hint": "h", "solution": "s", "check_lhs": "binomial(6,2)", "check_rhs": "16"},
        {"question": "Find ${}^{6}C_{2}$", "answer": "15", "hint": "h", "solution": "s", "check_lhs": "binomial(6,2)", "check_rhs": "15"}]
    run(review.next_card())
    q = json.loads(card_for(db, ch["mod"], "Keyed idea")["qcache"])
    assert q["answer"] == "15" and q["verified"] is True and fake_llm.json == []
    fake_llm.json = [{"correct": True, "feedback": "ok"}]
    assert run(review.answer(rid, "15", seconds=60))["verified"] is True
    assert "NOT machine-verified" not in fake_llm.prompts[-1]


def test_unverifiable_key_makes_the_grader_solve_it(fake_llm, db, fresh_chapter, quiet):
    ch = fresh_chapter
    rid = _due_card(db, ch, "Wordy idea")
    fake_llm.json = [{"question": "State the rule", "answer": "symmetry", "hint": "h", "solution": "s", "check_lhs": "1", "check_rhs": "1"}]
    run(review.next_card())
    assert json.loads(card_for(db, ch["mod"], "Wordy idea")["qcache"])["verified"] is None  # 1 == 1 proves nothing
    fake_llm.json = [{"correct": True, "feedback": "ok"}]
    run(review.answer(rid, "symmetry"))
    assert "NOT machine-verified" in fake_llm.prompts[-1]


def test_gives_up_rewriting_after_three_wrong_keys(fake_llm, db, fresh_chapter, quiet):
    ch = fresh_chapter
    _due_card(db, ch, "Stubborn idea")
    bad = {"question": "Q", "answer": "9", "hint": "h", "solution": "s", "check_lhs": "2+2", "check_rhs": "9"}
    fake_llm.json = [bad, bad, bad, bad]
    run(review.next_card())
    assert len(fake_llm.json) == 1  # exactly three tries
    assert json.loads(card_for(db, ch["mod"], "Stubborn idea")["qcache"])["verified"] is False
