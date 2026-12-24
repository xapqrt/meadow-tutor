"""Spaced review of IDEAS, scheduled by FSRS (the algorithm in modern Anki).

Every idea becomes a card the moment it is taught (ledger.mark), so nothing taught is left to fade. A card is linked
to its idea by (chapter, name), so it survives the chapter being replanned. Each review asks a FRESH question that
needs the idea (never the same question twice, so it trains understanding, not memory of one answer). Ratings:
again (wrong / gave up), hard (right with a hint), good (right), easy (right and quick). The teacher also reviews
due ideas inside lessons, and using a due idea correctly in a lesson counts as a review.
"""
from __future__ import annotations

import asyncio
import json
import time
from datetime import datetime, timezone

from fsrs import Card, Rating

from . import library, ledger, llm, style, teacher, verify

RATINGS = {"again": Rating.Again, "hard": Rating.Hard, "good": Rating.Good, "easy": Rating.Easy}
EASY_SECONDS = 25  # right, no hint, and this fast = easy


def _init_review(con):
    for stmt in ("ALTER TABLE reviews ADD COLUMN idea TEXT", "ALTER TABLE reviews ADD COLUMN qcache TEXT"):
        try:
            con.execute(stmt)
        except Exception:
            pass
    con.execute("CREATE INDEX IF NOT EXISTS idx_reviews_doc_idea ON reviews(doc_id, idea)")


def db():
    return library.db_init("review", _init_review, teacher.db)


def rate(con, rid: int, rating: str) -> float | None:
    """Apply a rating to a card; returns days until it is due again."""
    r = con.execute("SELECT card FROM reviews WHERE id=?", (rid,)).fetchone()
    if not r or rating not in RATINGS:
        return None
    card = Card.from_dict(json.loads(r["card"])) if r["card"] else Card()
    card, _ = teacher._FSRS.review_card(card, RATINGS[rating])
    con.execute("UPDATE reviews SET card=?, due=?, reps=reps+1, interval=?, qcache=NULL WHERE id=?",
                (json.dumps(card.to_dict()), card.due.timestamp(), card.stability or 1, rid))
    con.commit()
    return round((card.due.timestamp() - time.time()) / 86400, 1)


def add_ideas(doc_id: int, ids, status: str) -> int:
    """Give every taught idea a card (once). A freshly taught idea comes back soon; one already used correctly later."""
    con = db()
    made = 0
    for i in ledger._ids(ids):
        r = con.execute("SELECT name, concept, statement, ts FROM ideas WHERE id=? AND doc_id=?", (i, doc_id)).fetchone()
        if not r or con.execute("SELECT 1 FROM reviews WHERE doc_id=? AND lower(idea)=lower(?)", (doc_id, r["name"])).fetchone():
            continue
        when = datetime.fromtimestamp(r["ts"] or time.time(), timezone.utc)
        card, _ = teacher._FSRS.review_card(Card(), Rating.Good if status == "checked" else Rating.Hard, review_datetime=when)
        con.execute("INSERT INTO reviews(doc_id,concept,prompt,interval,due,card,idea) VALUES(?,?,?,?,?,?,?)",
                    (doc_id, r["concept"], f"{r['name']}: {r['statement']}", card.stability or 1, card.due.timestamp(),
                     json.dumps(card.to_dict()), r["name"]))
        made += 1
    con.commit()
    return made


def sync(doc_id: int | None = None) -> int:
    """Cards for every taught idea that has none yet (ideas taught before this existed, or after a replan)."""
    from . import ledger
    ledger.db()
    con = db()
    made = 0
    for d in [doc_id] if doc_id else [r["doc_id"] for r in con.execute("SELECT DISTINCT doc_id FROM ideas")]:
        for st in ("checked", "taught"):
            made += add_ideas(d, [r["id"] for r in con.execute("SELECT id FROM ideas WHERE doc_id=? AND status=?", (d, st))], st)
    return made


def _idea(con, card) -> dict | None:
    if not card["idea"]:
        return None
    r = con.execute("SELECT * FROM ideas WHERE doc_id=? AND lower(name)=lower(?)", (card["doc_id"], card["idea"])).fetchone()
    return dict(r) if r else None


def due_cards(con, limit: int = 50) -> list[dict]:
    return [dict(r) for r in con.execute("SELECT * FROM reviews WHERE due<=? ORDER BY due LIMIT ?", (time.time(), limit))]


def counts() -> dict:
    con = db()
    rows = con.execute("SELECT doc_id, COUNT(*) n FROM reviews WHERE due<=? GROUP BY doc_id", (time.time(),)).fetchall()
    return {"total": sum(r["n"] for r in rows), "by_chapter": {r["doc_id"]: r["n"] for r in rows}}


Q_SCHEMA = {"type": "object", "properties": {
    "question": {"type": "string"}, "answer": {"type": "string"}, "hint": {"type": "string"}, "solution": {"type": "string"},
    "check_lhs": {"type": "string"}, "check_rhs": {"type": "string"}},
    "required": ["question", "answer", "hint", "solution", "check_lhs", "check_rhs"]}
TRIES = 3  # rewrite a question whose answer key SymPy proves wrong


_making: dict[int, asyncio.Future] = {}  # card id -> question being written (two requests share one model call)


async def _question(con, card: dict) -> dict:
    """A fresh short question that needs this idea (cached on the card until it is answered)."""
    r = con.execute("SELECT qcache FROM reviews WHERE id=?", (card["id"],)).fetchone()
    if r and r["qcache"]:
        return json.loads(r["qcache"])
    if card["id"] in _making:
        return await asyncio.shield(_making[card["id"]])
    fut = asyncio.get_running_loop().create_future()
    _making[card["id"]] = fut
    try:
        q = await _write_question(con, card)
        fut.set_result(q)
        return q
    except Exception as e:
        fut.set_exception(e)
        fut.exception()  # mark retrieved: nobody else may be waiting
        raise
    finally:
        _making.pop(card["id"], None)


async def _write_question(con, card: dict) -> dict:
    from . import profile
    profile.current.set(card["doc_id"])
    idea = _idea(con, card)
    basis = (f"the idea '{idea['name']}': {idea['statement']} (chapter concept: {idea['concept']})" if idea
             else f"this point the student saved to remember: {card['prompt']}" if card["concept"] == SAVED
             else f"this point the student once missed: {card['prompt']}")
    taught = [r["name"] for r in con.execute("SELECT name FROM ideas WHERE doc_id=? AND status!='todo'", (card["doc_id"],))]
    prompt = ("Write ONE short JEE-style recall question (solvable in under 2 minutes, no options) that genuinely needs "
              f"{basis}. Use only ideas the student has been taught: {', '.join(taught[:40]) or 'just this one'}. "
              "Make it a NEW question each time, not the textbook example. Use $LaTeX$." + style.block(card["doc_id"]) +
              "answer: the final answer only. hint: one nudge that does not give it away. solution: 2-4 "
              "lines. check_lhs / check_rhs: two plain SymPy expressions (binomial(n,r), factorial, Rational, sqrt, I; "
              "no LaTeX) that are equal exactly when your answer is right: either compute the answer (lhs = the "
              "computation, rhs = the answer) or plug your answer into the question's condition. If the answer is not a "
              f"number or expression, use '1' and '1'.\n(variation seed: {card['reps']}-{int(time.time()) % 97})")
    for _ in range(TRIES):
        raw = await llm.ask(prompt, schema=Q_SCHEMA, model="balanced", timeout=120)
        lhs, rhs = str(raw.get("check_lhs", "")).strip(), str(raw.get("check_rhs", "")).strip()
        ok = None if lhs == rhs else verify.check(lhs, rhs)  # '1' == '1' proves nothing
        if ok is not False:
            break  # proven right, or not machine-checkable (then the grader re-solves it)
    q = {k: ledger.tex(str(raw.get(k, ""))) for k in ("question", "answer", "hint", "solution")}
    q["verified"] = ok
    con.execute("UPDATE reviews SET qcache=? WHERE id=?", (json.dumps(q), card["id"]))
    con.commit()
    return q


def _pick(con, last_doc: int | None, skip: list[int]) -> dict | None:
    """The most overdue card, preferring a different chapter from the last one (interleaving helps memory)."""
    cards = [c for c in due_cards(con) if c["id"] not in skip]
    if not cards:
        return None
    return next((c for c in cards if c["doc_id"] != last_doc), cards[0])


async def next_card(last_doc: int | None = None, skip: list[int] | None = None) -> dict:
    con = db()
    card = _pick(con, last_doc, skip or [])
    if not card:
        return {"done": True, "remaining": 0}
    q = await _question(con, card)
    idea = _idea(con, card)
    chap = con.execute("SELECT chapter FROM documents WHERE id=?", (card["doc_id"],)).fetchone()
    nxt = _pick(con, card["doc_id"], [card["id"], *(skip or [])])
    if nxt and not nxt.get("qcache"):  # get the next question ready while this one is being answered
        asyncio.create_task(_prefetch(nxt["id"]))
    return {"done": False, "id": card["id"], "doc_id": card["doc_id"], "chapter": chap["chapter"] if chap else "",
            "concept": card["concept"], "idea": idea["name"] if idea else None, "question": q["question"],
            "hint": q["hint"], "remaining": len(due_cards(con))}


async def prepare(n: int = 2) -> None:
    """Have the first due questions written before the student opens Review (called when the desk loads)."""
    con = db()
    for c in [c for c in due_cards(con, n) if not c.get("qcache")]:
        await _prefetch(c["id"])


async def _prefetch(rid: int) -> None:
    try:
        con = db()
        r = con.execute("SELECT * FROM reviews WHERE id=?", (rid,)).fetchone()
        if r:
            await _question(con, dict(r))
    except Exception:
        pass


G_SCHEMA = {"type": "object", "properties": {"correct": {"type": "boolean"}, "feedback": {"type": "string"}},
            "required": ["correct", "feedback"]}


def rating_for(correct: bool, hinted: bool, seconds: float) -> str:
    if not correct:
        return "again"
    if hinted:
        return "hard"
    return "easy" if seconds and seconds < EASY_SECONDS else "good"


async def answer(rid: int, text: str, hinted: bool = False, seconds: float = 0, gave_up: bool = False,
                 confidence: str | None = None) -> dict:
    con = db()
    r = con.execute("SELECT * FROM reviews WHERE id=?", (rid,)).fetchone()
    if not r:
        return {"error": "No such card"}
    card = dict(r)
    q = json.loads(card["qcache"]) if card["qcache"] else None
    if not q:
        return {"error": "This card has no open question"}
    if gave_up or not text.strip():
        correct, feedback = False, "No worries: here is how it goes. It will come back soon."
    else:
        g = await llm.ask(f"A student answered a recall question. Is the answer correct (equivalent forms count; a "
                          f"wrong final value is wrong)? feedback: 1-2 encouraging lines, saying what was missing if wrong.\n\n"
                          f"QUESTION: {q['question']}\nCORRECT ANSWER: {q['answer']}"
                          + ("" if q.get("verified") else " (NOT machine-verified: solve it yourself first and trust "
                             "your own answer if they differ)") + f"\nWORKED SOLUTION: {q['solution']}\n"
                          f"STUDENT: {text}", schema=G_SCHEMA, model="fast", timeout=90)
        correct, feedback = bool(g.get("correct")), str(g.get("feedback", ""))
    rating = rating_for(correct, hinted, seconds)
    if confidence == "guess" and rating == "easy":
        rating = "good"  # a lucky guess is not an easy recall
    days = rate(con, rid, rating)
    from . import insights
    insights.record(card["doc_id"], "review", None if gave_up else confidence, correct)
    idea = _idea(con, card)
    if correct:
        con.execute("INSERT INTO events(doc_id,kind) VALUES(?,?)", (card["doc_id"], "review_done"))
    else:
        con.execute("INSERT INTO mistakes(doc_id,concept,question,student,tag) VALUES(?,?,?,?,?)",
                    (card["doc_id"], card["concept"], q["question"], text[:500], "forgot"))
    con.commit()
    return {"correct": correct, "feedback": feedback, "answer": q["answer"], "solution": q["solution"], "rating": rating,
            "verified": q.get("verified"), "idea": {"name": idea["name"], "statement": idea["statement"]} if idea else None,
            "days": days, "remaining": len(due_cards(con))}


SAVED = "Saved from a lesson"


def add_saved(doc_id: int, text: str) -> int:
    """A card the student made from a teacher message ("make a flashcard"): reviewed like any other idea."""
    import re
    con = db()
    body = re.sub(r"```[\s\S]*?```", " ", text).strip()[:900]
    card, _ = teacher._FSRS.review_card(Card(), Rating.Good)
    rid = con.execute("INSERT INTO reviews(doc_id,concept,prompt,interval,due,card) VALUES(?,?,?,?,?,?)",
                      (doc_id, SAVED, body, card.stability or 1, card.due.timestamp(), json.dumps(card.to_dict()))).lastrowid
    con.commit()
    return rid


def used_in_lesson(con, doc_id: int, ids) -> list[str]:
    """The teacher saw the student use these ideas correctly: a due card for any of them counts as reviewed (good)."""
    done = []
    for i in ledger._ids(ids):
        r = con.execute("SELECT r.id, i.name FROM ideas i JOIN reviews r ON r.doc_id=i.doc_id AND lower(r.idea)=lower(i.name) "
                        "WHERE i.id=? AND i.doc_id=? AND r.due<=?", (i, doc_id, time.time())).fetchone()
        if r:
            rate(con, r["id"], "good")
            done.append(r["name"])
    return done
