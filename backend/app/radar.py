"""10-Second First-Move Radar Gym: train strategic problem-recognition muscle without grinding algebra.

For each chapter's CTS/PYQ bank, extracts trigger phrases + opening move + hidden-skeleton cluster tag.
Students get 10 seconds to spot the trigger clue and pick the first move; misses reveal an X-Ray overlay
highlighting the trigger phrases and clustering sibling problems that share the same skeleton.
"""
from __future__ import annotations

import json
import re
import time

from . import curriculum, library, llm

SCHEMA = """
CREATE TABLE IF NOT EXISTS radar_cards(
  q_id INTEGER PRIMARY KEY, doc_id INTEGER,
  triggers TEXT, first_move TEXT, distractors TEXT, skeleton TEXT, why TEXT, ts REAL
);
CREATE TABLE IF NOT EXISTS radar_attempts(
  id INTEGER PRIMARY KEY, doc_id INTEGER, q_id INTEGER,
  correct INTEGER, seconds REAL, picked_triggers TEXT, ts REAL
);
CREATE INDEX IF NOT EXISTS idx_radar_doc ON radar_cards(doc_id);
CREATE INDEX IF NOT EXISTS idx_radar_att ON radar_attempts(doc_id, ts);
"""

CARD_SCHEMA = {
    "type": "object",
    "properties": {
        "triggers": {"type": "array", "items": {"type": "string"}},
        "first_move": {"type": "string"},
        "distractors": {"type": "array", "items": {"type": "string"}},
        "skeleton": {"type": "string"},
        "why": {"type": "string"},
    },
    "required": ["triggers", "first_move", "distractors", "skeleton", "why"],
}

# Fast heuristic trigger & skeleton detector for instant zero-LLM fallback
_PATTERNS = [
    (r"\b(smooth|frictionless)\b.*\b(free to move|movable)\b|\b(wedge|plank)\b", "Conservation of Linear Momentum (Horizontal)",
     "No external horizontal force → conserve p_x first, then energy."),
    (r"\b(elastic|collision|rebound|restitution)\b", "Impulse-Momentum + Coefficient of Restitution",
     "Write momentum conservation + e = (v2-v1)/(u1-u2) immediately."),
    (r"\b(rolling|without slipping|torque|angular|moment of inertia|pulley.*mass)\b", "Torque about Instantaneous Axis / COM + No-Slip Constraint",
     "Pair τ = Iα with a = αR (or choose the contact point to kill friction torque)."),
    (r"\b(max|minimum|extremum|greatest|least|stationary)\b", "Differentiate / AM-GM / Cauchy-Schwarz Bound",
     "Check if AM-GM or symmetry gives the extremum before taking derivatives."),
    (r"\b(argand|modulus|argument|complex|z\^|omega|roots of unity)\b", "Geometric Interpretation on Argand Plane",
     "Plot the locus (circle/perpendicular bisector/rotation) before expanding x + iy."),
    (r"\b(limit|tends to|->|infinity|0/0)\b", "Standard Expansion (Taylor) or Dominant Term",
     "Replace sin/ln/exp with first 2 Taylor terms instead of blindly applying L'Hôpital."),
    (r"\b(capacitor|inductor|steady state|t\s*=\s*0|switch)\b", "Boundary State Check (t=0+ vs t=∞)",
     "Cap = short at t=0+, open at t=∞; Inductor = open at t=0+, short at t=∞."),
]


def _init_radar(con):
    con.executescript(SCHEMA)


def db():
    return library.db_init("radar", _init_radar, curriculum.db)


def _heuristic_card(q: dict) -> dict:
    text = q.get("text") or ""
    low = text.lower()
    for pat, move, why in _PATTERNS:
        m = re.search(pat, low)
        if m:
            trig = text[m.start():m.end()].strip()[:60]
            return {
                "triggers": [trig] if trig else [q.get("concept") or "key condition"],
                "first_move": move,
                "distractors": [
                    "Expand all coordinates in Cartesian form blindly",
                    "Apply standard constant-acceleration kinematics directly",
                    "Assume static equilibrium and balance forces only",
                ],
                "skeleton": move.split("+")[0].strip()[:40],
                "why": why,
            }
    # Generic fallback using the question's concept & longest noun-like phrase
    words = [w for w in re.findall(r"[A-Za-z][A-Za-z0-9\-]{3,}", text) if w.lower() not in {"find", "what", "which", "that", "with", "from", "then", "value", "given"}]
    trigs = words[:2] or [q.get("concept") or "given condition"]
    concept = q.get("concept") or "Core invariant"
    return {
        "triggers": trigs,
        "first_move": f"Set up the governing invariant for {concept}",
        "distractors": [
            "Substitute numerical options directly without setup",
            "Ignore constraints and apply a 1D formula",
            "Differentiate immediately before simplifying",
        ],
        "skeleton": concept[:40],
        "why": f"The trigger terms ({', '.join(trigs)}) point directly to {concept}.",
    }


async def _ensure_card(con, q: dict, use_llm: bool = True) -> dict:
    r = con.execute("SELECT * FROM radar_cards WHERE q_id=?", (q["id"],)).fetchone()
    if r:
        return {
            "q_id": r["q_id"],
            "triggers": json.loads(r["triggers"] or "[]"),
            "first_move": r["first_move"],
            "distractors": json.loads(r["distractors"] or "[]"),
            "skeleton": r["skeleton"],
            "why": r["why"],
        }
    card = None
    if use_llm:
        prompt = (
            "You are training a JEE Advanced student's 10-second strategic First-Move Radar.\n"
            f"Concept: {q.get('concept') or ''}\nQuestion: {(q.get('text') or '')[:600]}\n"
            "Extract: (1) 1-3 exact short trigger substrings copied verbatim from the question text that scream the strategy, "
            "(2) the single sharpest opening move (<=12 words, no algebra), "
            "(3) 3 plausible but wrong first-move distractors, "
            "(4) a short 2-4 word hidden-skeleton cluster name (e.g. 'Horizontal Momentum Conservation'), "
            "(5) a 1-sentence 'why' tying the trigger words to the move."
        )
        try:
            data = await llm.ask(prompt, schema=CARD_SCHEMA, model="fast", timeout=35)
            if isinstance(data, dict) and data.get("first_move"):
                card = data
        except Exception:
            card = None
    if not card:
        card = _heuristic_card(q)

    con.execute(
        "INSERT OR REPLACE INTO radar_cards(q_id, doc_id, triggers, first_move, distractors, skeleton, why, ts) "
        "VALUES(?,?,?,?,?,?,?,?)",
        (q["id"], q["chapter_doc"], json.dumps(card["triggers"]), card["first_move"],
         json.dumps(card["distractors"][:3]), card["skeleton"], card["why"], time.time()),
    )
    con.commit()
    return {"q_id": q["id"], **card}


async def next_round(doc_id: int, skip_ids: list[int] | None = None, use_llm: bool = True) -> dict:
    """Return a 10-second Radar round for the chapter."""
    con = db()
    skip = set(skip_ids or [])
    qs = curriculum.questions_for(doc_id, None, k=80)
    cand = [q for q in qs if q["id"] not in skip]
    if not cand:
        cand = qs
    if not cand:
        curriculum.ensure_built(doc_id)
        return {"empty": True, "message": "No practice questions for this chapter yet; they are being built from your workbook."}

    # Prefer questions not recently attempted
    attempted = {r[0] for r in con.execute("SELECT q_id FROM radar_attempts WHERE doc_id=? ORDER BY ts DESC LIMIT 30", (doc_id,))}
    pick = next((q for q in cand if q["id"] not in attempted), cand[0])
    card = await _ensure_card(con, pick, use_llm=use_llm)

    # Deterministic option ordering per q_id so tests & UI are stable
    opts = [card["first_move"], *card["distractors"][:3]]
    rot = pick["id"] % len(opts)
    shuffled = opts[rot:] + opts[:rot]
    correct_idx = shuffled.index(card["first_move"])

    return {
        "empty": False,
        "q_id": pick["id"],
        "label": pick.get("label") or f"Q{pick['id']}",
        "concept": pick.get("concept") or "",
        "text": pick.get("text") or "",
        "options": shuffled,
        "correct_index": correct_idx,
        "time_limit": 10,
        "triggers": card["triggers"],
        "skeleton": card["skeleton"],
        "why": card["why"],
    }


def record_attempt(doc_id: int, q_id: int, choice: int, correct_index: int, seconds: float, picked_triggers: list[str] | None = None) -> dict:
    con = db()
    ok = int(choice == correct_index)
    con.execute(
        "INSERT INTO radar_attempts(doc_id, q_id, correct, seconds, picked_triggers, ts) VALUES(?,?,?,?,?,?)",
        (doc_id, q_id, ok, round(float(seconds), 2), json.dumps(picked_triggers or []), time.time()),
    )
    con.commit()

    card = con.execute("SELECT triggers, first_move, skeleton, why FROM radar_cards WHERE q_id=?", (q_id,)).fetchone()
    skeleton = card["skeleton"] if card else ""
    siblings = []
    if skeleton:
        rows = con.execute(
            "SELECT rc.q_id, q.label, substr(q.text, 1, 120) AS snippet "
            "FROM radar_cards rc JOIN questions q ON q.id=rc.q_id "
            "WHERE rc.doc_id=? AND lower(rc.skeleton)=lower(?) AND rc.q_id!=? LIMIT 5",
            (doc_id, skeleton, q_id),
        ).fetchall()
        siblings = [dict(r) for r in rows]

    stats = con.execute(
        "SELECT COUNT(*) n, COALESCE(SUM(correct),0) ok, COALESCE(AVG(seconds),0) avg_s FROM radar_attempts WHERE doc_id=?",
        (doc_id,),
    ).fetchone()
    return {
        "correct": bool(ok),
        "seconds": round(float(seconds), 2),
        "triggers": json.loads(card["triggers"]) if card else [],
        "first_move": card["first_move"] if card else "",
        "skeleton": skeleton,
        "why": card["why"] if card else "",
        "siblings": siblings,
        "stats": {"total": stats["n"], "accuracy": round(stats["ok"] / max(1, stats["n"]), 2), "avg_seconds": round(stats["avg_s"], 1)},
    }
