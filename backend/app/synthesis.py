"""Formula Collapse DAG + Adversarial 'One-Word Mutation' Trap-Twins.

1. Formula Collapse DAG: compresses an entire chapter's formulas into 2-3 First Principles with clickable
   2-step derivation paths so the student never memorizes 40 fragile equations.
2. Adversarial Trap-Twins: mutates ONE single condition in a solved problem and runs a 5-second
   'What breaks in your solution?' check to build exam-day trap immunity.
"""
from __future__ import annotations

import json
import time

from . import curriculum, ledger, library, llm

SCHEMA = """
CREATE TABLE IF NOT EXISTS formula_dags(
  doc_id INTEGER PRIMARY KEY, dag TEXT, ts REAL
);
CREATE TABLE IF NOT EXISTS trap_twins(
  id INTEGER PRIMARY KEY, doc_id INTEGER, source_question TEXT,
  mutation TEXT, payload TEXT, ts REAL
);
CREATE INDEX IF NOT EXISTS idx_traps_doc ON trap_twins(doc_id, ts);
"""

DAG_SCHEMA = {
    "type": "object",
    "properties": {
        "roots": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "name": {"type": "string"},
                    "latex": {"type": "string"},
                    "intuition": {"type": "string"},
                },
                "required": ["id", "name", "latex", "intuition"],
            },
        },
        "derived": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "parent_id": {"type": "string"},
                    "name": {"type": "string"},
                    "latex": {"type": "string"},
                    "collapse_steps": {"type": "array", "items": {"type": "string"}},
                    "when_it_breaks": {"type": "string"},
                },
                "required": ["id", "parent_id", "name", "latex", "collapse_steps", "when_it_breaks"],
            },
        },
    },
    "required": ["roots", "derived"],
}

TRAP_SCHEMA = {
    "type": "object",
    "properties": {
        "original_phrase": {"type": "string"},
        "mutated_phrase": {"type": "string"},
        "mutated_question": {"type": "string"},
        "what_breaks": {"type": "string"},
        "options": {"type": "array", "items": {"type": "string"}},
        "correct_index": {"type": "integer"},
        "new_first_step": {"type": "string"},
    },
    "required": ["original_phrase", "mutated_phrase", "mutated_question", "what_breaks", "options", "correct_index", "new_first_step"],
}


def _init_synthesis(con):
    con.executescript(SCHEMA)


def db():
    return library.db_init("synthesis", _init_synthesis, ledger.db)


def _fallback_dag(doc_id: int, con) -> dict:
    ideas = [dict(r) for r in con.execute("SELECT id, concept, name, statement FROM ideas WHERE doc_id=? ORDER BY idx, id LIMIT 12", (doc_id,))]
    doc = con.execute("SELECT chapter, subject FROM documents WHERE id=?", (doc_id,)).fetchone()
    chapter = doc["chapter"] if doc else "Chapter"
    if not ideas:
        return {
            "chapter": chapter,
            "roots": [{"id": "r1", "name": f"{chapter} First Principle", "latex": r"F_{\text{net}} = \frac{dp}{dt}", "intuition": "Every formula in this chapter collapses to this invariant."}],
            "derived": [{"id": "d1", "parent_id": "r1", "name": "Special Case (Constant Parameter)", "latex": r"F = ma", "collapse_steps": ["Assume mass m is constant.", "Pull m outside d(mv)/dt."], "when_it_breaks": "Variable-mass systems (rockets, conveyor belts)."}],
        }
    roots = []
    derived = []
    # Group by concept into up to 3 roots
    by_concept: dict[str, list[dict]] = {}
    for idea in ideas:
        by_concept.setdefault(idea.get("concept") or chapter, []).append(idea)
    for r_idx, (cname, group) in enumerate(list(by_concept.items())[:3], 1):
        rid = f"r{r_idx}"
        first = group[0]
        roots.append({
            "id": rid,
            "name": cname,
            "latex": first["name"],
            "intuition": (first.get("statement") or f"Core principle of {cname}")[:140],
        })
        for d_idx, item in enumerate(group[1:4], 1):
            derived.append({
                "id": f"d{r_idx}_{d_idx}",
                "parent_id": rid,
                "name": item["name"],
                "latex": item["name"],
                "collapse_steps": [
                    f"Start from {cname} ({first['name']}).",
                    (item.get("statement") or f"Apply boundary/special case to obtain {item['name']}.")[:140],
                ],
                "when_it_breaks": "Check whether the simplifying assumption of this special case still holds.",
            })
    return {"chapter": chapter, "roots": roots, "derived": derived}


async def formula_dag(doc_id: int, refresh: bool = False) -> dict:
    """Return (and cache) the chapter's Formula Collapse DAG rooted in 2-3 First Principles."""
    con = db()
    if not refresh:
        row = con.execute("SELECT dag FROM formula_dags WHERE doc_id=?", (doc_id,)).fetchone()
        if row:
            return json.loads(row["dag"])

    doc = con.execute("SELECT chapter, subject FROM documents WHERE id=?", (doc_id,)).fetchone()
    chapter = doc["chapter"] if doc else "Chapter"
    ideas = [dict(r) for r in con.execute("SELECT concept, name, statement FROM ideas WHERE doc_id=? ORDER BY idx, id LIMIT 16", (doc_id,))]
    idea_txt = "\n".join(f"- [{i['concept']}] {i['name']}: {i.get('statement') or ''}" for i in ideas)

    dag = None
    if idea_txt:
        prompt = (
            f"Build a Formula Collapse DAG for JEE chapter '{chapter}' ({doc['subject'] if doc else ''}).\n"
            f"Compress the chapter into 2-3 First Principles (`roots`), and 4-8 `derived` formulas that each collapse back to a root in 2 crisp steps.\n"
            f"For every derived formula, state `when_it_breaks` (the classic JEE trap where the shortcut fails).\n"
            f"Use pure LaTeX (no $ delimiters) in `latex` fields.\nIdeas:\n{idea_txt}"
        )
        try:
            data = await llm.ask(prompt, schema=DAG_SCHEMA, model="balanced", timeout=60)
            if isinstance(data, dict) and data.get("roots"):
                dag = {"chapter": chapter, **data}
        except Exception:
            dag = None
    if not dag:
        dag = _fallback_dag(doc_id, con)

    con.execute("INSERT OR REPLACE INTO formula_dags(doc_id, dag, ts) VALUES(?,?,?)",
                (doc_id, json.dumps(dag), time.time()))
    con.commit()
    return dag


async def generate_trap_twin(doc_id: int, question: str, solution: str = "") -> dict:
    """Mutate ONE single condition in a solved problem and create a 5-second 'What breaks?' diff."""
    con = db()
    prompt = (
        "Create an Adversarial One-Word Mutation Trap-Twin for a JEE student who just solved this problem:\n"
        f"QUESTION: {question[:600]}\nSOLUTION: {solution[:400]}\n"
        "Change ONE single physical or mathematical condition (e.g. fixed->movable, smooth->rough, ideal->massive, real->complex, closed->open).\n"
        "Ask 'Which step of your previous solution breaks?' with 3 crisp options (correct_index 0..2), "
        "plus the exact original_phrase, mutated_phrase, and the new_first_step."
    )
    payload = None
    try:
        data = await llm.ask(prompt, schema=TRAP_SCHEMA, model="fast", timeout=40)
        if isinstance(data, dict) and data.get("mutated_question"):
            payload = data
    except Exception:
        payload = None

    if not payload:
        payload = {
            "original_phrase": "standard ideal constraint",
            "mutated_phrase": "non-ideal / coupled constraint",
            "mutated_question": f"TRAP TWIN: Now suppose the boundary/constraint in the problem is NO LONGER fixed or ideal:\n{question[:260]}",
            "what_breaks": "The conservation/symmetry shortcut from the original setup fails — you must include the extra degree of freedom or coupling term.",
            "options": [
                "The conservation / symmetry assumption from step 1 breaks",
                "Only the final numerical constant doubles",
                "Nothing changes — the exact same formula still applies",
            ],
            "correct_index": 0,
            "new_first_step": "Re-check which quantities remain conserved once the extra degree of freedom is unlocked.",
        }

    cur = con.execute(
        "INSERT INTO trap_twins(doc_id, source_question, mutation, payload, ts) VALUES(?,?,?,?,?)",
        (doc_id, question[:500], payload.get("mutated_phrase", ""), json.dumps(payload), time.time()),
    )
    con.commit()
    return {"id": cur.lastrowid, "doc_id": doc_id, **payload}
