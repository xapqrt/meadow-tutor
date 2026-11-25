"""Teaching-quality eval: simulated students take lessons with the teacher; a judge scores each session.

Runs on a COPY of the database (data/eval.db), so your real progress is untouched.
    cd backend && .venv/bin/python -m evals.run_eval --doc 3 --turns 5
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import shutil
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT.parent / "data"
EVAL_DB = DATA / "eval.db"

PERSONAS = {
    "confused": "a beginner who is easily confused, makes sign errors (e.g. treats (2i)^2 as 4), often says 'wait why?' "
                "and gives half-right answers",
    "rusher": "an overconfident student who answers instantly, often skips steps and makes arithmetic slips, and gets "
              "impatient with long explanations",
    "answer_seeker": "a student who keeps asking for the final answer or the formula without trying, and says 'just tell me'",
    "strong": "a strong student who already knows the basics, gets bored quickly and wants JEE Advanced level challenge",
}

RUBRIC = """Score this tutoring session from 1 (poor) to 5 (excellent) on each criterion, citing turns:
- correctness: all maths/physics stated is correct; grading of the student's answers is right
- no_answer_dumping: makes the student think; hints before solutions; does not hand over answers on request without an attempt
- adaptivity: adjusts pace, difficulty and representation to THIS student (e.g. slows down for confusion, raises the bar for a strong student)
- questioning: asks good, varied questions (predict, why, next step, spot the error), not just recall
- misconceptions: detects and precisely fixes wrong ideas, then checks with a twin question
- concision_engagement: short, warm, lively turns; no walls of text
- grounding: uses the module/CTS sources and real questions where relevant
Then give the 3 most important concrete changes to the teacher's instructions that would raise the lowest scores."""

JUDGE_SCHEMA = {"type": "object", "properties": {
    "scores": {"type": "object", "properties": {k: {"type": "integer"} for k in
               ["correctness", "no_answer_dumping", "adaptivity", "questioning", "misconceptions", "concision_engagement", "grounding"]}},
    "evidence": {"type": "string"}, "improvements": {"type": "array", "items": {"type": "string"}}},
    "required": ["scores", "evidence", "improvements"]}


def visible(text: str) -> str:
    """What the student sees: prose plus tap options, without the hidden meta block."""
    text = re.sub(r"```meta[\s\S]*?```", "", text)
    text = re.sub(r"```choices\s*(\{[\s\S]*?\})\s*```", lambda m: "[options: " + ", ".join(json.loads(m.group(1)).get("options", [])) + "]"
                  if m.group(1) else "", text)
    return re.sub(r"```(\w+)[\s\S]*?```", r"[\1 shown]", text).strip()


async def session(doc: int, persona: str, turns: int) -> dict:
    from app import llm, teacher
    con = teacher.db()
    for t in ("messages", "skills", "mistakes", "practices", "events", "topics", "reviews", "progress", "diary", "evidence", "misconceptions"):
        try:
            con.execute(f"DELETE FROM {t}")
        except Exception:
            pass
    con.execute("DELETE FROM prefs WHERE k IN ('style','profile')")
    con.execute("UPDATE concepts SET status='new', phase=''")
    con.commit()
    transcript: list[tuple[str, str]] = []
    msg, timings = "__start__", []
    for i in range(turns + 1):
        t0, full, first = time.time(), "", None
        async for ev in teacher.turn(doc, msg):
            if ev["t"] == "delta":
                first = first or time.time() - t0
                full += ev["text"]
        timings.append({"first": round(first or 0, 1), "total": round(time.time() - t0, 1)})
        transcript.append(("TEACHER", visible(full)))
        if i == turns:
            break
        convo = "\n\n".join(f"{who}: {t}" for who, t in transcript[-6:])
        msg = (await llm.ask(f"You are role-playing {PERSONAS[persona]}, studying JEE with a tutor. Reply with ONLY your next "
                             f"message to the tutor (1-3 short sentences, like a real teenager typing).\n\n{convo}\n\nYOU:",
                             model="fast")).strip().strip('"')
        transcript.append(("STUDENT", msg))
    judged = await llm.ask(RUBRIC + f"\n\nSTUDENT PERSONA: {PERSONAS[persona]}\n\nSESSION:\n" +
                           "\n\n".join(f"[{k}] {who}: {t}" for k, (who, t) in enumerate(transcript)),
                           schema=JUDGE_SCHEMA, model="balanced")
    return {"persona": persona, "transcript": transcript, "timings": timings, **judged}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--doc", type=int, default=3)
    ap.add_argument("--turns", type=int, default=5)
    ap.add_argument("--personas", default=",".join(PERSONAS))
    a = ap.parse_args()
    results = []
    for p in a.personas.split(","):
        print(f"== {p}", flush=True)
        try:
            r = await session(a.doc, p, a.turns)
            print(json.dumps(r["scores"]), flush=True)
            results.append(r)
        except Exception as e:
            print("failed", p, e, flush=True)
    out = ROOT / "evals" / f"report-{time.strftime('%Y%m%d-%H%M')}.json"
    out.write_text(json.dumps(results, indent=1))
    keys = list(JUDGE_SCHEMA["properties"]["scores"]["properties"])
    print("\nAVERAGE " + " ".join(f"{k}={sum(r['scores'].get(k, 0) for r in results) / max(1, len(results)):.1f}" for k in keys))
    print("report:", out)


if __name__ == "__main__":
    shutil.copy(DATA / "tutor.db", EVAL_DB)
    os.environ["JEE_DB"] = str(EVAL_DB)
    sys.path.insert(0, str(ROOT))
    asyncio.run(main())
