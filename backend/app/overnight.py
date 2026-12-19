"""Overnight 'Study Director' Daemon: pre-compiles tomorrow's 0ms-latency interactive session while your Mac sits idle.

Reads the chapter's Idea Garden, wilting FSRS cards, recent mistakes, and next untaught ideas, and builds a
ready-to-play session bundle in SQLite (`prepared_sessions`):
  - 45s Cognitive X-Ray probes
  - Break-It-First Composable JSX (`ui`) micro-lab (with `useStageParam` auto-tweening)
  - Voice-first Director script with inline stage cues
  - 10s First-Move Radar warm-up round
  - Formula Collapse DAG snapshot
  - Pre-cached Sanity-Check drills, Ghost-Step Fade-1 derivation, Chem pathways/exceptions, and Pre-Flight Checklist
"""
from __future__ import annotations

import asyncio
import json
import time
from datetime import date

from . import accuracy, chem, ledger, library, llm, radar, review, synthesis, xray

SCHEMA = """
CREATE TABLE IF NOT EXISTS prepared_sessions(
  id INTEGER PRIMARY KEY, doc_id INTEGER, day TEXT, status TEXT,
  bundle TEXT, ts REAL, UNIQUE(doc_id, day)
);
CREATE INDEX IF NOT EXISTS idx_prep_day ON prepared_sessions(day, ts);
"""

LAB_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "hook": {"type": "string"},
        "jsx": {"type": "string"},
        "director_script": {"type": "string"},
        "minutes": {"type": "integer"},
    },
    "required": ["title", "hook", "jsx", "director_script", "minutes"],
}


def _init_overnight(con):
    con.executescript(SCHEMA)


def db():
    return library.db_init("overnight", _init_overnight, ledger.db)


def _default_lab(chapter: str, idea_name: str, idea_stmt: str) -> dict:
    """Instant zero-latency Break-It-First JSX micro-lab + Director script using auto-tweening useStageParam."""
    safe_title = f"{chapter}: {idea_name}"
    jsx = f"""const [k, setK] = useStageParam('k', 2);
const [angle, setAngle] = useStageParam('angle', 35);
const rad = angle * Math.PI / 180;
const val = +(k * Math.sin(rad)).toFixed(2);
const critical = val > 2.5;
return (
  <Stage title={json.dumps(safe_title)} subtitle="Break it first: push the parameter past the critical threshold">
    <Split>
      <div>
        <Slider label="Parameter k" value={{k}} min={{0.5}} max={{5}} step={{0.1}} onChange={{setK}} />
        <Slider label="Angle θ (°)" value={{angle}} min={{0}} max={{90}} step={{1}} onChange={{setAngle}} />
        <Metric label="Response" value={{val}} unit="" status={{critical ? 'warn' : 'ok'}} />
      </div>
      <div>
        <Formula tex="R = k \\\\sin\\\\theta" highlight={{critical ? 'sin' : ''}} />
        <Callout tone={{critical ? 'warn' : 'info'}}>
          {{critical ? 'Threshold crossed — notice how the response saturates near 90°.' : 'Keep dragging k or θ until the system flips state.'}}
        </Callout>
      </div>
    </Split>
  </Stage>
);"""
    script = (
        f"[focus:stage] Welcome back. Today we're cracking {idea_name} in {chapter} without a single wall of text. "
        f"[animate:angle 20->72] Watch the angle sweep up and see the response climb toward the threshold. "
        f"[pause:interact] Push it past the critical value, then hit Spacebar and tell me why it flips."
    )
    return {
        "title": safe_title,
        "hook": f"Poke {idea_name} until it breaks — then lock in the exact law.",
        "jsx": jsx,
        "director_script": script,
        "minutes": 12,
        "idea_statement": idea_stmt,
    }


async def prepare_session(doc_id: int | None = None, day: str | None = None, use_llm: bool = True) -> dict:
    """Pre-compile a complete 0ms-latency interactive session bundle for `doc_id` (or the top-priority chapter)."""
    con = db()
    day = day or date.today().isoformat()

    if doc_id is None:
        # Pick chapter with most due reviews or next untaught idea
        row = con.execute(
            "SELECT d.id FROM documents d WHERE d.kind='module' "
            "ORDER BY (SELECT COUNT(*) FROM reviews r WHERE r.doc_id=d.id AND r.due<=?) DESC, d.id ASC LIMIT 1",
            (time.time(),),
        ).fetchone()
        if not row:
            row = con.execute("SELECT id FROM documents ORDER BY id ASC LIMIT 1").fetchone()
        if not row:
            raise ValueError("No chapters in library to prepare")
        doc_id = int(row["id"])

    doc = con.execute("SELECT id, subject, chapter FROM documents WHERE id=?", (doc_id,)).fetchone()
    if not doc:
        raise ValueError(f"Document {doc_id} not found")

    next_idea = con.execute(
        "SELECT id, concept, name, statement FROM ideas WHERE doc_id=? AND status='todo' ORDER BY idx, id LIMIT 1",
        (doc_id,),
    ).fetchone()
    idea_name = next_idea["name"] if next_idea else doc["chapter"]
    idea_stmt = (next_idea["statement"] if next_idea else "") or ""
    concept = next_idea["concept"] if next_idea else doc["chapter"]

    due_reviews = con.execute(
        "SELECT COUNT(*) FROM reviews WHERE doc_id=? AND due<=?", (doc_id, time.time())
    ).fetchone()[0]
    recent_mistakes = [
        dict(r) for r in con.execute(
            "SELECT concept, tag, question FROM mistakes WHERE doc_id=? ORDER BY ts DESC LIMIT 5", (doc_id,)
        )
    ]

    # 1. Pre-build X-Ray, Radar round, Formula DAG, and v3 Precision Labs (0ms hydration)
    xray_pack = await xray.generate_probes(doc_id, concept=concept) if use_llm else {
        "run_id": 0, "doc_id": doc_id, "concept": concept,
        "probes": xray._fallback_probes([dict(next_idea)] if next_idea else [{"id": 0, "name": idea_name, "statement": idea_stmt}]),
    }
    radar_round = await radar.next_round(doc_id, use_llm=use_llm)
    dag = await synthesis.formula_dag(doc_id)
    sanity_drills = await accuracy.chapter_sanity_drills(doc_id) if use_llm else accuracy.sanity_drills()
    ghost_derivation = (
        await accuracy.chapter_ghost_derivation(doc_id, fade_level=1)
        if use_llm
        else accuracy.ghost_derivation(doc_id, fade_level=1)
    )
    preflight = accuracy.preflight_checklist(doc_id)
    top_tax = preflight["by_mode"][0] if preflight.get("by_mode") else None
    top_tax_mode = top_tax["mode"] if top_tax else None
    chem_bundle = {
        "organic": chem.get_organic_pathways(),
        "inorganic": chem.get_inorganic_exceptions(),
    }

    # 2. Pre-build Break-It-First JSX micro-lab + Voice Director script
    lab = None
    if use_llm:
        prompt = (
            f"Pre-compile tomorrow's 0ms Break-It-First interactive micro-lab for JEE chapter '{doc['chapter']}', idea '{idea_name}'.\n"
            f"Idea: {idea_stmt}\nRecent mistakes: {json.dumps(recent_mistakes[:3])}\n"
            f"Top 7-day marks-lost failure mode: {top_tax['label'] if top_tax else 'none'} (bias the challenge to catch this slip).\n"
            "Write:\n"
            "- `jsx`: 15-30 lines of React function body using ONLY these primitives: Stage, Split, Slider, Formula, Plot, Metric, Callout, Toggle, StepDeck, ActionButton and `useStageParam` / `useState`.\n"
            "- `director_script`: 3-4 punchy spoken sentences with inline cues like [focus:...] [animate:var a->b] [pause:interact]. Zero textbook fluff.\n"
            "- `hook`: 1-line playable challenge.\n"
            "- `minutes`: estimated focused session length (8-20)."
        )
        try:
            data = await llm.ask(prompt, schema=LAB_SCHEMA, model="balanced", timeout=60)
            if isinstance(data, dict) and data.get("jsx") and data.get("director_script"):
                lab = data
        except Exception:
            lab = None
    if not lab:
        lab = _default_lab(doc["chapter"], idea_name, idea_stmt)

    bundle = {
        "doc_id": doc_id,
        "subject": doc["subject"],
        "chapter": doc["chapter"],
        "day": day,
        "concept": concept,
        "target_idea": idea_name,
        "due_reviews": due_reviews,
        "recent_mistakes": recent_mistakes,
        "xray": xray_pack,
        "lab": lab,
        "radar": radar_round,
        "formula_dag": dag,
        "sanity_drills": sanity_drills,
        "ghost_derivation": ghost_derivation,
        "preflight": preflight,
        "top_tax_mode": top_tax_mode,
        "chem": chem_bundle,
        "prepared_at": time.time(),
    }
    con.execute(
        "INSERT OR REPLACE INTO prepared_sessions(doc_id, day, status, bundle, ts) VALUES(?,?,?,?,?)",
        (doc_id, day, "ready", json.dumps(bundle), time.time()),
    )
    con.commit()
    return bundle


def get_session(doc_id: int | None = None, day: str | None = None) -> dict | None:
    """Fetch the latest pre-compiled session bundle at 0ms latency."""
    con = db()
    if doc_id is not None and day is not None:
        r = con.execute("SELECT bundle FROM prepared_sessions WHERE doc_id=? AND day=?", (doc_id, day)).fetchone()
    elif doc_id is not None:
        r = con.execute("SELECT bundle FROM prepared_sessions WHERE doc_id=? ORDER BY ts DESC LIMIT 1", (doc_id,)).fetchone()
    else:
        r = con.execute("SELECT bundle FROM prepared_sessions ORDER BY ts DESC LIMIT 1").fetchone()
    return json.loads(r["bundle"]) if r else None


def main():
    """CLI entry point for macOS launchd overnight daemon: `python -m app.overnight`."""
    review.sync()
    bundle = asyncio.run(prepare_session(use_llm=True))
    print(f"Prepared overnight session for {bundle['chapter']} ({bundle['target_idea']}) on {bundle['day']}", flush=True)


if __name__ == "__main__":
    main()
