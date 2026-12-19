"""What the desk shows about you, all from data the app already keeps:

- garden: every idea as a plant (seed = not taught, sprout = taught, bloom = used it yourself); how healthy it looks
  is FSRS's estimate that you still remember it, so ideas you are forgetting visibly wilt.
- calibration: how often you are right when you say "sure" vs "guess", and whether guessing pays under JEE marking.
- patterns: your mistakes clustered by root cause across chapters, each with a drill (rebuilt at most weekly).
- letter: a short note from your teacher the first time you open the app each week.
- plan: a session for the minutes you have (reviews, the next idea, ready CTS questions).
- search: find any moment in any chat.
"""
from __future__ import annotations

import json
import re
import time
from datetime import datetime, timezone

from fsrs import Card

from . import library, curriculum, ledger, llm, review, teacher

SCHEMA = """
CREATE TABLE IF NOT EXISTS calibration(id INTEGER PRIMARY KEY, doc_id INTEGER, source TEXT, confidence TEXT,
  correct INTEGER, ts REAL);
CREATE TABLE IF NOT EXISTS insights(kind TEXT PRIMARY KEY, data TEXT, ts REAL);
CREATE TABLE IF NOT EXISTS points(id INTEGER PRIMARY KEY, doc_id INTEGER, source TEXT, delta INTEGER, note TEXT, ts REAL);
"""
# Bets: the more sure you say you are, the more you win AND lose. Honest confidence pays: staking "sure" only
# beats "fairly sure" when you are right more than 60% of the time, and "fairly sure" beats "guessing" above 50%.
# "guessing" is exactly JEE marking (+4 / -1).
BETS = {"sure": (8, -6), "unsure": (6, -3), "guess": (4, -1)}
BONUS = {"classmate": 10, "estimate": 2, "ghost": 2}
CONFIDENCE = ("sure", "unsure", "guess")
JEE_RIGHT, JEE_WRONG = 4, -1  # marks: attempting pays when p*4 - (1-p) > 0, i.e. p > 20%


def _init_insights(con):
    con.executescript(SCHEMA)
    con.execute("CREATE INDEX IF NOT EXISTS idx_calibration_ts ON calibration(ts)")


def db():
    return library.db_init("insights", _init_insights, review.db)


# ---------------- garden ----------------
def garden() -> list[dict]:
    con = db()
    out = []
    for c in con.execute("SELECT id, subject, chapter FROM documents WHERE kind='module' ORDER BY id"):
        cards = {r["idea"].lower(): r for r in con.execute("SELECT idea, card, due FROM reviews WHERE doc_id=? AND idea IS NOT NULL", (c["id"],))}
        plants = []
        for i in ledger.all_ideas(c["id"]):
            r = cards.get(i["name"].lower())
            health = None
            if r and r["card"]:
                try:
                    health = round(teacher._FSRS.get_card_retrievability(Card.from_dict(json.loads(r["card"])),
                                                                         datetime.now(timezone.utc)), 2)
                except Exception:
                    health = None
            plants.append({"id": i["id"], "name": i["name"], "concept": i["concept"], "status": i["status"],
                           "health": health, "due": bool(r and r["due"] <= time.time())})
        if plants:
            out.append({"id": c["id"], "subject": c["subject"], "chapter": c["chapter"], "plants": plants})
    return out


# ---------------- calibration ----------------
def record(doc_id: int, source: str, confidence: str | None, correct: bool) -> int:
    """Log how sure they were vs whether they were right, and settle the bet. Returns the points won or lost."""
    if confidence not in CONFIDENCE:
        return 0
    con = db()
    con.execute("INSERT INTO calibration(doc_id,source,confidence,correct,ts) VALUES(?,?,?,?,?)",
                (doc_id, source, confidence, int(correct), time.time()))
    con.commit()
    win, lose = BETS[confidence]
    delta = win if correct else lose
    award(doc_id, "bet", delta, f"bet '{confidence}' and {'right' if correct else 'wrong'}")
    return delta


def award(doc_id: int, source: str, delta: int, note: str) -> int:
    con = db()
    con.execute("INSERT INTO points(doc_id,source,delta,note,ts) VALUES(?,?,?,?,?)", (doc_id, source, int(delta), note[:120], time.time()))
    con.commit()
    return int(delta)


def bet_note(delta: int, confidence: str) -> str:
    label = {"sure": "Sure", "unsure": "Fairly sure", "guess": "Guessing"}[confidence]
    return f"Bet settled ({label}): {delta:+d} points"


def points_summary() -> dict:
    con = db()
    day0 = time.mktime(time.strptime(time.strftime("%Y-%m-%d"), "%Y-%m-%d"))
    s = lambda since: con.execute("SELECT COALESCE(SUM(delta),0) FROM points WHERE ts>=?", (since,)).fetchone()[0]  # noqa: E731
    recent = [dict(r) for r in con.execute("SELECT source, delta, note, ts FROM points ORDER BY id DESC LIMIT 8")]
    by = {r["source"]: r["n"] for r in con.execute("SELECT source, SUM(delta) n FROM points WHERE ts>=? GROUP BY source", (time.time() - 7 * 86400,))}
    return {"today": s(day0), "week": s(time.time() - 7 * 86400), "total": s(0), "by_source": by, "recent": recent}


def calibration() -> dict:
    rows = db().execute("SELECT confidence, COUNT(*) n, SUM(correct) r FROM calibration GROUP BY confidence").fetchall()
    by = {r["confidence"]: {"n": r["n"], "right": r["r"] or 0, "rate": round((r["r"] or 0) / r["n"], 2)} for r in rows}
    g = by.get("guess")
    advice = None
    if g and g["n"] >= 5:
        ev = g["rate"] * JEE_RIGHT + (1 - g["rate"]) * JEE_WRONG
        advice = (f"Your guesses are right {round(g['rate'] * 100)}% of the time, so under JEE marking a guess is worth "
                  f"{ev:+.1f} marks on average: {'keep attempting them' if ev > 0 else 'skip them unless you can rule options out'}.")
    s = by.get("sure")
    if s and s["n"] >= 5 and s["rate"] < 0.8:
        advice = ((advice + " ") if advice else "") + (f"When you feel sure you are right only {round(s['rate'] * 100)}% "
                                                         "of the time: slow down and check before you commit.")
    return {"by": by, "total": sum(v["n"] for v in by.values()), "advice": advice}


# ---------------- cached weekly insights ----------------
def _cached(kind: str) -> tuple[dict | None, float]:
    r = db().execute("SELECT data, ts FROM insights WHERE kind=?", (kind,)).fetchone()
    return (json.loads(r["data"]), r["ts"]) if r else (None, 0)


def _store(kind: str, data: dict) -> None:
    con = db()
    con.execute("INSERT OR REPLACE INTO insights(kind,data,ts) VALUES(?,?,?)", (kind, json.dumps(data), time.time()))
    con.commit()


PAT_SCHEMA = {"type": "object", "properties": {"patterns": {"type": "array", "items": {"type": "object", "properties": {
    "name": {"type": "string"}, "why": {"type": "string"}, "fix": {"type": "string"}, "doc_id": {"type": "integer"},
    "drill": {"type": "string"}}, "required": ["name", "why", "fix", "doc_id", "drill"]}}}, "required": ["patterns"]}


def patterns() -> dict | None:
    data, _ = _cached("patterns")
    return data


def patterns_stale() -> bool:
    data, ts = _cached("patterns")
    n = db().execute("SELECT COUNT(*) FROM mistakes").fetchone()[0]
    return n >= 5 and (not data or time.time() - ts > 7 * 86400 or n >= data.get("mistakes", 0) + 5)


async def build_patterns() -> None:
    con = db()
    rows = con.execute("SELECT m.doc_id, d.chapter, m.concept, m.tag, m.question, m.student FROM mistakes m "
                       "LEFT JOIN documents d ON d.id=m.doc_id ORDER BY m.ts DESC LIMIT 60").fetchall()
    if len(rows) < 5:
        return
    lines = "\n".join(f"- doc {r['doc_id']} ({r['chapter']}) [{r['tag'] or 'untagged'}] {r['concept']}: "
                      f"{(r['question'] or '')[:160]} | wrote: {(r['student'] or '')[:80]}" for r in rows)
    data = await llm.ask("Here are a JEE student's recent mistakes across chapters. Find the 2-3 underlying HABITS behind "
                         "them (root causes like 'drops the r=0 term', 'misreads NOT questions', 'sign slips when "
                         "rearranging'), not topics. For each: name (max 6 words), why (one line, citing what you saw), "
                         "fix (one concrete habit to adopt), doc_id (the chapter it shows up in most) and drill (a "
                         "message the student can send their teacher to practise exactly this, in their voice).\n\n" + lines,
                         schema=PAT_SCHEMA, model="balanced", timeout=180)
    _store("patterns", {"patterns": data.get("patterns", [])[:3], "mistakes": con.execute("SELECT COUNT(*) FROM mistakes").fetchone()[0]})


def _week() -> str:
    return time.strftime("%G-W%V")


def letter() -> dict | None:
    data, _ = _cached("letter")
    return data if data and data.get("week") == _week() and not data.get("dismissed") else None


def letter_due() -> bool:
    data, _ = _cached("letter")
    if data and data.get("week") == _week():
        return False
    since = time.time() - 7 * 86400
    return db().execute("SELECT 1 FROM messages WHERE role='student' AND ts>? LIMIT 1", (since,)).fetchone() is not None


async def build_letter() -> None:
    con = db()
    since = time.time() - 7 * 86400
    right = con.execute("SELECT COUNT(*) FROM events WHERE kind IN ('answer_right','cts_done','review_done') AND ts>?", (since,)).fetchone()[0]
    msgs = con.execute("SELECT COUNT(*) FROM messages WHERE role='student' AND ts>?", (since,)).fetchone()[0]
    taught = con.execute("SELECT d.chapter, i.name FROM ideas i JOIN documents d ON d.id=i.doc_id WHERE i.status!='todo' AND i.ts>?", (since,)).fetchall()
    miss = con.execute("SELECT tag, COUNT(*) n FROM mistakes WHERE ts>? GROUP BY tag ORDER BY n DESC LIMIT 3", (since,)).fetchall()
    wilting = [p["name"] for g in garden() for p in g["plants"] if p["health"] is not None and p["health"] < 0.7][:6]
    nxt = [f"{c['chapter']}: {c['next']}" for c in _chapters_next()][:3]
    cal = calibration()
    facts = (f"Last 7 days: {msgs} messages, {right} right answers/reviews. Ideas learned: "
             f"{', '.join(f'{t[1]} ({t[0]})' for t in taught) or 'none'}. Mistake types: "
            ', '.join((m[0] or 'untagged') + ' x' + str(m[1]) for m in miss) + '. Fading from memory: '
             f"{', '.join(wilting) or 'nothing'}. Next up: {'; '.join(nxt) or 'unknown'}. Calibration: {cal.get('advice') or 'not enough data'}.")
    text = await llm.ask("You are this JEE student's teacher. Write them a short, warm, specific note for the start of "
                         "their week (90-140 words, Markdown, no heading): one thing they did well (cite it), one thing "
                         "slipping (cite it), and the plan for this week in 2-3 bullets. No generic motivation.\n\n" + facts,
                         model="balanced", timeout=180)
    if isinstance(text, str) and text.strip():
        _store("letter", {"week": _week(), "text": text.strip(), "dismissed": False})


def dismiss_letter() -> None:
    data, _ = _cached("letter")
    if data:
        _store("letter", {**data, "dismissed": True})


# ---------------- session planner ----------------
def _chapters_next() -> list[dict]:
    con = db()
    out = []
    for c in con.execute("SELECT d.id, d.chapter, MAX(m.ts) last FROM documents d LEFT JOIN messages m ON m.doc_id=d.id "
                         "WHERE d.kind='module' GROUP BY d.id ORDER BY last DESC NULLS LAST"):
        idea = con.execute("SELECT name, concept FROM ideas WHERE doc_id=? AND status='todo' ORDER BY idx LIMIT 1", (c["id"],)).fetchone()
        if idea:
            out.append({"id": c["id"], "chapter": c["chapter"], "next": idea["name"], "concept": idea["concept"]})
    return out


def plan(minutes: int) -> dict:
    """A session that fits the time: due reviews first, then new ideas, then CTS questions you are ready for."""
    minutes = max(10, min(180, int(minutes)))
    con = db()
    steps, left = [], minutes
    due = review.counts()["total"]
    if due:
        k = min(due, max(1, int(left * 0.25 / 1.5)))
        steps.append({"kind": "review", "minutes": round(k * 1.5), "text": f"Review {k} idea{'s' if k > 1 else ''} you are starting to forget"})
        left -= round(k * 1.5)
    nexts = _chapters_next()
    if nexts and left >= 8:
        c = nexts[0]
        k = max(1, min(3, int(left * 0.6 / 10)))
        names = [r["name"] for r in con.execute("SELECT name FROM ideas WHERE doc_id=? AND status='todo' ORDER BY idx LIMIT ?", (c["id"], k))]
        steps.append({"kind": "learn", "minutes": k * 10, "doc_id": c["id"], "text": f"Learn {', '.join(names)} ({c['chapter']})",
                      "ask": f"Let's learn {', '.join(names)} now."})
        left -= k * 10
    if left >= 6:
        for c in nexts or []:
            ready = [q for q in curriculum.questions_for(c["id"], c["concept"], k=40) if not q["used"] and ledger.tagged(q["id"])
                     and not ledger.missing_for(q["id"])]
            if ready:
                k = max(1, min(len(ready), left // 5))
                steps.append({"kind": "cts", "minutes": k * 5, "doc_id": c["id"], "text": f"{k} CTS question{'s' if k > 1 else ''} you are ready for ({c['chapter']})",
                              "ask": f"Give me {k} READY CTS question{'s' if k > 1 else ''}, one at a time."})
                left -= k * 5
                break
    return {"minutes": minutes, "steps": steps, "spare": max(0, left)}


# ---------------- search ----------------
def _sync_msg_fts(con) -> None:
    con.execute("CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(text, msg_id UNINDEXED)")
    last = con.execute("SELECT COALESCE(MAX(CAST(msg_id AS INTEGER)), 0) FROM messages_fts").fetchone()[0]
    rows = con.execute("SELECT id, text FROM messages WHERE id > ? AND kind IN ('text','turn')", (last,)).fetchall()
    if rows:
        con.executemany("INSERT INTO messages_fts(text, msg_id) VALUES(?, ?)",
                        [(re.sub(r"```[\s\S]*?```", " ", r["text"]), r["id"]) for r in rows])
        con.commit()


def search(q: str, limit: int = 30) -> list[dict]:
    q = q.strip()
    if len(q) < 2:
        return []
    con = db()
    rows = []
    tokens = re.findall(r"[A-Za-z0-9_]+", q)
    if tokens:
        try:
            _sync_msg_fts(con)
            fts_q = " ".join(f'"{t}"*' for t in tokens[:6])
            rows = con.execute(
                "SELECT m.id, m.doc_id, m.role, m.text, m.ts, d.chapter "
                "FROM messages_fts f JOIN messages m ON m.id=f.msg_id JOIN documents d ON d.id=m.doc_id "
                "WHERE messages_fts MATCH ? ORDER BY bm25(messages_fts), m.ts DESC LIMIT ?",
                (fts_q, limit),
            ).fetchall()
        except Exception:
            rows = []
    if not rows:
        rows = con.execute("SELECT m.id, m.doc_id, m.role, m.text, m.ts, d.chapter FROM messages m JOIN documents d ON d.id=m.doc_id "
                           "WHERE m.kind IN ('text','turn') AND m.text LIKE ? ORDER BY m.ts DESC LIMIT ?", (f"%{q}%", limit)).fetchall()
    out = []
    for r in rows:
        text = re.sub(r"```[\s\S]*?```", " ", r["text"])
        i = text.lower().find(q.lower())
        if i < 0:
            i = next((text.lower().find(t.lower()) for t in tokens if t.lower() in text.lower()), 0)
        out.append({"msg_id": r["id"], "doc_id": r["doc_id"], "chapter": r["chapter"], "role": r["role"], "ts": r["ts"],
                    "snippet": ("…" if i > 60 else "") + text[max(0, i - 60):i + 120].strip() + "…"})
    return out


# ---------------- what you are learning right now ----------------
def now_learning(doc_id: int) -> dict | None:
    con = db()
    st = teacher._state(con, doc_id)
    concept = st.get("concept")
    if not concept:
        return None
    ideas = [i for i in ledger.all_ideas(doc_id) if i["concept"] == concept]
    cur = next((i for i in ideas if i["status"] == "todo"), None) or (ideas[-1] if ideas else None)
    row = next((c for c in curriculum.concept_map(doc_id) if c["name"] == concept), None)
    return {"concept": concept, "phase": (row or {}).get("phase") or "", "taught": sum(i["status"] != "todo" for i in ideas), "total": len(ideas),
            "idea": {k: cur[k] for k in ("name", "statement", "status")} if cur else None}
