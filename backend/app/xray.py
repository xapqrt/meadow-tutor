"""Live Cognitive X-Ray: 45-second rapid-fire diagnostic that diffs the student's mental model against the
chapter's teaching ledger, auto-marks already-intuited ideas, and generates a surgical compressed patch.
"""
from __future__ import annotations

import json
import time

from . import curriculum, ledger, library, llm, teacher

SCHEMA = """
CREATE TABLE IF NOT EXISTS xray_runs(
  id INTEGER PRIMARY KEY, doc_id INTEGER, concept TEXT,
  probes TEXT, answers TEXT, diff TEXT, ts REAL
);
CREATE INDEX IF NOT EXISTS idx_xray_doc ON xray_runs(doc_id, ts);
"""

PROBE_SCHEMA = {
    "type": "object",
    "properties": {
        "probes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "idea_id": {"type": "integer"},
                    "idea_name": {"type": "string"},
                    "kind": {"type": "string", "enum": ["predict", "slider", "spot", "sign"]},
                    "prompt": {"type": "string"},
                    "options": {"type": "array", "items": {"type": "string"}},
                    "correct_index": {"type": "integer"},
                    "slider": {
                        "type": "object",
                        "properties": {
                            "label": {"type": "string"},
                            "unit": {"type": "string"},
                            "min": {"type": "number"},
                            "max": {"type": "number"},
                            "target": {"type": "number"},
                            "tolerance": {"type": "number"},
                        },
                    },
                    "why": {"type": "string"},
                },
                "required": ["id", "idea_id", "idea_name", "kind", "prompt", "why"],
            },
        }
    },
    "required": ["probes"],
}


def _init_xray(con):
    con.executescript(SCHEMA)


def db():
    return library.db_init("xray", _init_xray, ledger.db)


def _fallback_probes(ideas: list[dict]) -> list[dict]:
    """Deterministic zero-latency probes when LLM is unavailable or chapter is tiny."""
    probes = []
    for idx, idea in enumerate(ideas[:4]):
        stmt = (idea.get("statement") or idea.get("name") or "").strip()
        probes.append({
            "id": f"p{idx + 1}",
            "idea_id": int(idea["id"]),
            "idea_name": idea["name"],
            "kind": "predict",
            "prompt": f"Quick intuition check on {idea['name']}: which statement holds?",
            "options": [
                stmt[:140] if stmt else f"{idea['name']} holds under its standard assumptions",
                f"It always reverses sign when the primary variable doubles",
                f"It is independent of the governing parameters",
            ],
            "correct_index": 0,
            "why": stmt or f"Core principle of {idea['name']}.",
        })
    return probes


async def generate_probes(doc_id: int, concept: str | None = None) -> dict:
    """Generate 3-4 ultra-fast (10s each) intuition probes covering untaught/untested ideas."""
    con = db()
    q = "SELECT id, concept, name, statement, status FROM ideas WHERE doc_id=?"
    params: list = [doc_id]
    if concept:
        q += " AND lower(concept)=lower(?)"
        params.append(concept)
    q += " ORDER BY CASE status WHEN 'todo' THEN 0 WHEN 'taught' THEN 1 ELSE 2 END, idx, id LIMIT 6"
    ideas = [dict(r) for r in con.execute(q, params).fetchall()]
    if not ideas:
        cmap = curriculum.concept_map(doc_id)
        topic = concept or (cmap[0]["name"] if cmap else "this chapter")
        ideas = [{"id": 0, "concept": topic, "name": topic, "statement": f"Core intuition of {topic}", "status": "todo"}]

    target_concept = concept or ideas[0].get("concept") or "Chapter"
    idea_lines = "\n".join(f"- id={i['id']} | {i['name']}: {i.get('statement') or ''}" for i in ideas[:4])
    prompt = (
        f"Create 3 to 4 ultra-fast 10-second Cognitive X-Ray intuition probes for '{target_concept}'.\n"
        f"Goal: detect what the student ALREADY intuitively knows vs. exact misconceptions — NOT rote calculation.\n"
        f"Each probe must be solvable in <10 seconds by intuition (predict direction/limit/sign or drag a slider).\n"
        f"Ideas to probe:\n{idea_lines}\n"
        f"Keep prompts under 18 words. Provide 3 crisp options (correct_index 0..2) OR a slider spec."
    )
    probes = None
    try:
        data = await llm.ask(prompt, schema=PROBE_SCHEMA, model="fast", timeout=45)
        raw = data.get("probes") if isinstance(data, dict) else None
        if raw and isinstance(raw, list):
            probes = raw[:4]
    except Exception:
        probes = None
    if not probes:
        probes = _fallback_probes(ideas)

    cur = con.execute(
        "INSERT INTO xray_runs(doc_id, concept, probes, ts) VALUES(?,?,?,?)",
        (doc_id, target_concept, json.dumps(probes), time.time()),
    )
    con.commit()
    return {"run_id": cur.lastrowid, "doc_id": doc_id, "concept": target_concept, "probes": probes}


def evaluate(run_id: int, responses: list[dict]) -> dict:
    """Compute the mental-model diff: mark mastered ideas, isolate exact gaps, and build a 6-min patch prompt."""
    con = db()
    row = con.execute("SELECT * FROM xray_runs WHERE id=?", (run_id,)).fetchone()
    if not row:
        raise KeyError(f"xray run {run_id} not found")
    probes = json.loads(row["probes"] or "[]")
    by_id = {p["id"]: p for p in probes}

    mastered: list[dict] = []
    gaps: list[dict] = []
    fast_threshold_s = 12.0

    for ans in responses:
        pid = ans.get("id")
        p = by_id.get(pid)
        if not p:
            continue
        secs = float(ans.get("seconds") or 8.0)
        ok = False
        if p.get("kind") == "slider" and p.get("slider"):
            sl = p["slider"]
            val = float(ans.get("value", 0))
            ok = abs(val - float(sl.get("target", 0))) <= float(sl.get("tolerance", 1))
        else:
            ok = int(ans.get("choice", -1)) == int(p.get("correct_index", 0))

        entry = {
            "id": pid,
            "idea_id": p.get("idea_id", 0),
            "idea_name": p.get("idea_name", ""),
            "correct": ok,
            "seconds": round(secs, 1),
            "why": p.get("why", ""),
            "chosen": ans.get("choice", ans.get("value")),
        }
        if ok and secs <= fast_threshold_s * 1.5:
            mastered.append(entry)
        else:
            gaps.append(entry)

    # Auto-mark mastered ideas in teaching ledger so the tutor skips boring basics!
    mastered_ids = [m["idea_id"] for m in mastered if m.get("idea_id", 0) > 0]
    if mastered_ids:
        ledger.mark(row["doc_id"], mastered_ids, "taught")

    gap_names = [g["idea_name"] for g in gaps]
    mastered_names = [m["idea_name"] for m in mastered]
    minutes_saved = len(mastered) * 7
    est_patch_min = max(3, len(gaps) * 3)

    if gaps:
        patch_prompt = (
            f"COGNITIVE X-RAY COMPLETE for {row['concept']}. "
            f"Skip what I already intuited ({', '.join(mastered_names) or 'none'}). "
            f"Run a {est_patch_min}-minute surgical patch ONLY on my gaps: {', '.join(gap_names)}. "
            f"Start immediately with a Break-It-First interactive ```ui micro-lab for {gap_names[0]}."
        )
    else:
        patch_prompt = (
            f"COGNITIVE X-RAY: 100% intuition hit on {row['concept']} ({', '.join(mastered_names)}). "
            f"Skip all basics and drop me straight into a JEE Advanced trap-twin challenge on {row['concept']}."
        )

    diff = {
        "run_id": run_id,
        "doc_id": row["doc_id"],
        "concept": row["concept"],
        "mastered": mastered,
        "gaps": gaps,
        "minutes_saved": minutes_saved,
        "patch_minutes": est_patch_min,
        "patch_prompt": patch_prompt,
    }
    con.execute("UPDATE xray_runs SET answers=?, diff=? WHERE id=?",
                (json.dumps(responses), json.dumps(diff), run_id))
    con.commit()
    return diff


def latest(doc_id: int) -> dict | None:
    con = db()
    r = con.execute("SELECT diff FROM xray_runs WHERE doc_id=? AND diff IS NOT NULL ORDER BY ts DESC LIMIT 1",
                    (doc_id,)).fetchone()
    return json.loads(r["diff"]) if r else None
