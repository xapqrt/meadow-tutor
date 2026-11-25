"""Garden, calibration, weekly letter and patterns, session planner, search, now-learning, saved flashcards, notes,
explain, and the per-chapter style guide."""
import asyncio
import json
import time

from fastapi.testclient import TestClient

from app import builders, insights, ledger, review, style
from app.main import app
from conftest import BINOMIAL
from test_review import card_for, make_due, new_idea, quiet  # noqa: F401
from test_turn import todo_idea, turn

client = TestClient(app)


def run(c):
    return asyncio.run(c)


def test_garden_grows_with_teaching(db, fresh_chapter):
    ch = fresh_chapter
    a, b = new_idea(db, ch, "Seedling"), new_idea(db, ch, "Flower")
    ledger.mark(ch["mod"], [b], "checked")
    plot = next(g for g in insights.garden() if g["id"] == ch["mod"])
    plants = {p["name"]: p for p in plot["plants"]}
    assert plants["Seedling"]["status"] == "todo" and plants["Seedling"]["health"] is None
    assert plants["Flower"]["status"] == "checked" and 0.5 < plants["Flower"]["health"] <= 1


def test_overdue_ideas_wilt(db, fresh_chapter):
    ch = fresh_chapter
    i = new_idea(db, ch, "Fading")
    ledger.mark(ch["mod"], [i], "taught")
    c = card_for(db, ch["mod"], "Fading")
    card = json.loads(c["card"])
    card["last_review"] = "2025-01-01T00:00:00+00:00"  # not reviewed for a long time
    db.execute("UPDATE reviews SET card=?, due=? WHERE id=?", (json.dumps(card), time.time() - 3e7, c["id"]))
    db.commit()
    p = next(p for g in insights.garden() if g["id"] == ch["mod"] for p in g["plants"] if p["name"] == "Fading")
    assert p["health"] < 0.5 and p["due"]


def test_calibration_and_negative_marking_advice(db):
    db.execute("DELETE FROM calibration")
    db.commit()
    for k in range(10):
        insights.record(BINOMIAL, "review", "guess", k < 3)   # guesses right 30%
        insights.record(BINOMIAL, "review", "sure", k < 6)    # sure but right only 60%
    insights.record(BINOMIAL, "review", "nonsense", True)     # ignored
    c = insights.calibration()
    assert c["by"]["guess"]["rate"] == 0.3 and c["total"] == 20
    assert "+0.5 marks" in c["advice"] and "keep attempting" in c["advice"]  # 0.3*4 - 0.7 = +0.5
    assert "slow down" in c["advice"]


def test_confidence_from_a_lesson_is_recorded(fake_llm, db):
    db.execute("DELETE FROM calibration")
    db.commit()
    fake_llm.reply = 'Right!\n\n```meta\n{"move":"feedback","graded":{"correct":true,"tag":"","question":"q"}}\n```'

    async def go():
        return [e async for e in __import__("app.teacher", fromlist=["x"]).turn(BINOMIAL, "it is 6", None, "guess")]
    run(go())
    assert "THE STUDENT SAYS THEY ARE 'GUESS'" in fake_llm.prompts[-1]
    r = db.execute("SELECT confidence, correct, source FROM calibration").fetchone()
    assert (r["confidence"], r["correct"], r["source"]) == ("guess", 1, "lesson")


def test_review_with_confidence_and_idea_shown_after(fake_llm, db, fresh_chapter, quiet):  # noqa: F811
    ch = fresh_chapter
    i = new_idea(db, ch, "Shown idea", "taught")
    review.add_ideas(ch["mod"], [i], "taught")
    rid = card_for(db, ch["mod"], "Shown idea")["id"]
    make_due(db, rid)
    fake_llm.json = [{"question": "Q?", "answer": "A", "hint": "h", "solution": "s"}, {"correct": True, "feedback": "ok"}]
    run(review.next_card())
    out = run(review.answer(rid, "A", seconds=5, confidence="guess"))
    assert out["idea"] == {"name": "Shown idea", "statement": "Shown idea statement"}
    assert out["rating"] == "good"  # quick, but a guess: not "easy"


def test_session_plan_fits_the_time(db, fresh_chapter, quiet):  # noqa: F811
    p = insights.plan(40)
    assert sum(s["minutes"] for s in p["steps"]) + p["spare"] <= 40
    assert all(s["kind"] in ("review", "learn", "cts") for s in p["steps"])
    learn = next(s for s in p["steps"] if s["kind"] == "learn")
    assert learn["ask"].startswith("Let's learn") and learn["doc_id"]
    assert insights.plan(5)["minutes"] == 10  # clamped


def test_search_finds_a_moment(fake_llm):
    turn(fake_llm, "Here is the ZEBRAFISH trick for you.", {"move": "chat"}, msg="hello")
    hits = client.get("/api/search", params={"q": "zebrafish"}).json()
    assert hits and "ZEBRAFISH" in hits[0]["snippet"] and hits[0]["doc_id"] == BINOMIAL and hits[0]["msg_id"]
    assert client.get("/api/search", params={"q": "z"}).json() == []


def test_now_learning(db):
    i = todo_idea(db)
    db.execute("UPDATE progress SET concept=(SELECT concept FROM ideas WHERE id=?) WHERE doc_id=?", (i["id"], BINOMIAL))
    db.commit()
    n = client.get(f"/api/doc/{BINOMIAL}/now").json()
    assert n["concept"] and n["idea"]["status"] in ("todo", "taught", "checked") and n["total"] >= 1


def test_flashcard_from_a_message_is_reviewed_with_fresh_questions(fake_llm, db, quiet):  # noqa: F811
    rid = client.post(f"/api/doc/{BINOMIAL}/flashcard", json={"text": "The middle term of $(1+x)^{2n}$ is $T_{n+1}$.\n```meta\n{}\n```"}).json()["id"]
    make_due(db, rid)
    fake_llm.json = [{"question": "Q?", "answer": "A", "hint": "h", "solution": "s"}]
    run(review.next_card())
    assert "saved to remember" in fake_llm.prompts[-1] and "meta" not in fake_llm.prompts[-1]
    assert client.post(f"/api/doc/{BINOMIAL}/flashcard", json={"text": "  "}).status_code == 400


def test_save_to_notes_appends(db):
    a = client.post(f"/api/doc/{BINOMIAL}/notes", json={"text": "first note"}).json()["id"]
    b = client.post(f"/api/doc/{BINOMIAL}/notes", json={"text": "second note\n```meta\n{\"x\":1}\n```"}).json()["id"]
    md = db.execute("SELECT markdown FROM sheets WHERE id=?", (a,)).fetchone()["markdown"]
    assert a == b and "first note" in md and "second note" in md and "meta" not in md


def test_explain(fake_llm):
    r = client.post(f"/api/doc/{BINOMIAL}/explain", json={"text": "middle term", "context": "…"})
    assert r.status_code == 200 and r.json()["text"] == "ok" and "middle term" in fake_llm.prompts[-1]


def test_weekly_letter_and_patterns(fake_llm, db, monkeypatch):
    db.execute("DELETE FROM insights")
    db.commit()
    assert insights.letter_due() in (True, False)
    monkeypatch.setattr(insights.llm, "ask", fake_llm.ask)
    run(insights.build_letter())
    assert insights.letter()["text"] == "ok" and not insights.letter_due()
    client.post("/api/letter/dismiss")
    assert insights.letter() is None
    for k in range(6):
        db.execute("INSERT INTO mistakes(doc_id,concept,question,student,tag) VALUES(?,?,?,?,?)", (BINOMIAL, "c", f"q{k}", "x", "Careless"))
    db.commit()
    assert insights.patterns_stale()
    fake_llm.json = [{"patterns": [{"name": "Sign slips", "why": "w", "fix": "f", "doc_id": BINOMIAL, "drill": "d"}] * 5}]
    run(insights.build_patterns())
    assert len(insights.patterns()["patterns"]) == 3 and not insights.patterns_stale()
    assert set(client.get("/api/insights").json()) == {"garden", "calibration", "patterns", "letter"}


def test_style_guide_replaces_hardcoded_examples(fake_llm, db, fresh_chapter):
    ch = fresh_chapter
    assert style.get(ch["mod"]) == ""
    run(style.ensure(ch["mod"]))  # chat writes it once when missing
    assert style.get(ch["mod"]) == "ok" and "CHAPTER STYLE" in style.block(ch["mod"])
    from test_builders import good_plan
    p = good_plan(ch)
    p["style"] = "- write vectors in bold\n- SI units"
    fake_llm.agent_out = {"plan.json": p}
    db.execute("DELETE FROM built WHERE doc_id=? AND what='agent_plan'", (ch["mod"],))
    db.commit()
    assert run(builders.plan(ch["mod"]))
    assert style.get(ch["mod"]).startswith("- write vectors")  # the agent's guide wins
    fake_llm.json = [{"concepts": []}]
    run(ledger.build_ideas(ch["mod"]))
    assert "write vectors in bold" in fake_llm.prompts[-1] and "Pascal" not in fake_llm.prompts[-1]


def test_instant_check_for_the_question_card(db):
    def setx(e):
        db.execute("UPDATE progress SET expect=? WHERE doc_id=?", (json.dumps(e), BINOMIAL))
        db.commit()
    from app import teacher
    setx({"question": "q", "answer": "21C6", "sympy": {"expr": "x", "expected": "binomial(21,6)"}})
    v = lambda a: client.post(f"/api/doc/{BINOMIAL}/check", json={"text": a}).json()["verdict"]  # noqa: E731
    assert [v(a) for a in ("21c6", "^{21}C_{6}", "it is 21c6", "54264")] == ["right"] * 4
    assert v("22c6") == "nomatch" and v("no idea") == "unsure"
    setx({"question": "q", "answer": "B"})
    assert v("b") == "right" and v("(B) because") == "right" and v("d") == "wrong" and v("maybe") == "unsure"
    assert teacher.quick_check(BINOMIAL, "d")["key"] == "B"


def test_bets_settle_with_the_teachers_grade(fake_llm, db):
    before = insights.points_summary()["total"]
    fake_llm.reply = 'Yes!\n\n```meta\n{"move":"feedback","graded":{"correct":true,"tag":"","question":"q"}}\n```'

    async def go():
        return [e async for e in __import__("app.teacher", fromlist=["x"]).turn(BINOMIAL, "(B)", None, "sure")]
    evs = run(go())
    assert any(e.get("t") == "note" and "+8 points" in e.get("text", "") for e in evs)
    assert insights.points_summary()["total"] == before + 8


def test_points_from_blitz_and_speed_are_clamped():
    before = insights.points_summary()["total"]
    assert client.post(f"/api/doc/{BINOMIAL}/points", json={"source": "tf", "delta": 5, "note": "blitz"}).json()["ok"]
    client.post(f"/api/doc/{BINOMIAL}/points", json={"source": "speed", "delta": 999, "note": "cheat"})
    assert insights.points_summary()["total"] == before + 5 + 30
    assert client.post(f"/api/doc/{BINOMIAL}/points", json={"source": "bet", "delta": 50}).status_code == 400  # bets: teacher-graded only


def test_covered_topic_plus_graded_bet_does_not_lock_the_database(fake_llm, db):
    """Regression: an uncommitted 'covered' insert + a bet written on another connection = 'database is locked' after 30 s."""
    import time as _t
    fake_llm.reply = ('Right!\n\n```meta\n{"move":"feedback","concept":"Pascal","covered":"used Pascal twice",'
                      '"graded":{"correct":true,"tag":"","question":"q"}}\n```')

    async def go():
        return [e async for e in __import__("app.teacher", fromlist=["x"]).turn(BINOMIAL, "(B)", None, "sure")]
    t = _t.time()
    evs = run(go())
    assert _t.time() - t < 10, "the turn waited on a database lock"
    assert not any(e.get("t") == "error" for e in evs)
    assert any("+8 points" in e.get("text", "") for e in evs)
