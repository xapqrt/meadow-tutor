"""Overnight preparation: do the expensive work once, so tomorrow's study is instant and cheap.
    cd backend && .venv/bin/python prep.py --doc 3
Every step is skipped if already done, so it's safe to re-run. Progress: data/prep_status.json
"""
from __future__ import annotations

import argparse
import asyncio
import json
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from app import agent, animate, curriculum, exam, llm, studio, teacher, tutor  # noqa: E402

STATUS = tutor.ROOT / "data" / "prep_status.json"
status: dict = {"started": time.time(), "steps": {}}


def mark(step: str, state: str, detail: str = "") -> None:
    status["steps"][step] = {"state": state, "detail": detail, "ts": time.time()}
    STATUS.write_text(json.dumps(status, indent=1))
    print(f"[{time.strftime('%H:%M:%S')}] {step}: {state} {detail}", flush=True)


SPECS_SCHEMA = {"type": "object", "properties": {"items": {"type": "array", "items": {"type": "object", "properties": {
    "concept": {"type": "string"}, "spec": {"type": "object"}}, "required": ["concept", "spec"]}}}, "required": ["items"]}


async def animations(doc: int) -> None:
    con = teacher.db()
    con.execute("CREATE TABLE IF NOT EXISTS concept_media(doc_id INTEGER, concept TEXT, spec TEXT, url TEXT, PRIMARY KEY(doc_id, concept))")
    cmap = curriculum.concept_map(doc)
    have = {r["concept"] for r in con.execute("SELECT concept FROM concept_media WHERE doc_id=? AND url IS NOT NULL", (doc,))}
    todo = [c for c in cmap if c["name"] not in have]
    if not todo:
        return mark("animations", "done", "already prepared")
    mark("animations", "running", f"planning {len(todo)} intuition videos")
    prompt = ("For each JEE concept below, design ONE short intuition animation using exactly one of these Manim templates "
              "(fill only its fields): steps {lines:[LaTeX], notes:[captions]} | brackets {n, r} | graph {expr in x and a, "
              "a:[from,to], x:[min,max], y:[min,max]} | argand {points:[[x,y]], ops} | vectors {vectors:[[dx,dy]]} | pascal "
              "{rows, highlight} | projectile {v, angle} | numberline {range, intervals} | points {items:[LaTeX]}. Always add a "
              "short title. Pick the template that shows WHY the idea is true, not just what it says. LaTeX must be valid "
              "(escape backslashes for JSON).\n\n" + "\n".join(f"- {c['name']} (traps: {'; '.join(c['traps'][:2])})" for c in todo))
    data = await llm.ask(prompt, schema=SPECS_SCHEMA, model="balanced", timeout=420)
    ok = 0
    for it in data.get("items", []):
        spec = it.get("spec") or {}
        try:
            out = await animate.render(spec)
            con.execute("INSERT OR REPLACE INTO concept_media(doc_id,concept,spec,url) VALUES(?,?,?,?)",
                        (doc, it["concept"], json.dumps(spec), f"/api/anim/{out.name}"))
            con.commit()
            ok += 1
            mark("animations", "running", f"{ok} rendered")
        except Exception as e:
            print("  render failed", it.get("concept"), str(e)[-200:], flush=True)
    mark("animations", "done", f"{ok} intuition videos ready")


async def keys(doc: int) -> None:
    con = exam.db()
    qs = [{**dict(r), "options": json.loads(r["options"] or "[]")} for r in
          con.execute("SELECT * FROM questions WHERE chapter_doc=? AND answer IS NULL", (doc,))]
    if not qs:
        return mark("answer keys", "done", "already prepared")
    for i in range(0, len(qs), 12):
        mark("answer keys", "running", f"{i}/{len(qs)}")
        try:
            await exam._ensure_keys(con, qs[i:i + 12])
        except Exception as e:
            print("  keys batch failed", e, flush=True)
    n = con.execute("SELECT COUNT(*) FROM questions WHERE chapter_doc=? AND answer IS NOT NULL", (doc,)).fetchone()[0]
    mark("answer keys", "done", f"{n} CTS answers ready")


async def documents(doc: int) -> None:
    con = teacher.db()
    kinds = {r["kind"] for r in con.execute("SELECT kind FROM sheets WHERE doc_id=?", (doc,))}
    for kind in ("guide", "formula", "mindmap"):
        if kind in kinds:
            continue
        mark("documents", "running", kind)
        try:
            await studio.make(doc, kind)
        except Exception as e:
            print("  studio failed", kind, e, flush=True)
    mark("documents", "done", "study guide, formula sheet, mind map")


async def notes(doc: int) -> None:
    con = agent.db()
    if con.execute("SELECT 1 FROM jobs WHERE doc_id=? AND task LIKE 'Overnight:%' AND status='done'", (doc,)).fetchone():
        return mark("chapter notes", "done", "already prepared")
    task = ("Overnight: complete chapter notes for every concept in chapter_map.json, in teaching order. For each concept: "
            "intuition first, the key formulas, one fully worked example from the module, the classic traps, and 2 solved "
            "CTS questions from cts_questions.json (verified with SymPy). Add a ```manim block where a short animation helps "
            "(see SIM_GUIDE.md for sim blocks).")
    cur = con.execute("INSERT INTO jobs(doc_id,task,status,steps,ts) VALUES(?,?,?,?,?)", (doc, task, "queued", "[]", time.time()))
    con.commit()
    mark("chapter notes", "running", "agent writing full notes")
    await agent._run(cur.lastrowid)
    j = agent.job(cur.lastrowid)
    mark("chapter notes", j["status"], j.get("error") or "")


def ocr_rest(doc: int) -> None:
    p = tutor.ocr_progress(doc)
    if p["done"] >= p["total"]:
        return mark(f"read doc {doc}", "done", "all pages read")
    mark(f"read doc {doc}", "running", f"{p['done']}/{p['total']} pages")
    subprocess.run([str(tutor.OCR_PY), str(tutor.OCR_WORKER), str(doc)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    mark(f"read doc {doc}", "done", f"{tutor.ocr_progress(doc)['done']} pages read")


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--doc", type=int, default=3)
    ap.add_argument("--also", type=int, nargs="*", default=[1])
    a = ap.parse_args()
    for step in (animations, keys, documents, notes):
        try:
            await step(a.doc)
        except Exception as e:
            mark(step.__name__, "failed", str(e)[:200])
    for d in a.also:  # other chapters: read every page, then map it
        try:
            ocr_rest(d)
            await curriculum.build_map(d)
            mark(f"map doc {d}", "done", f"{len(curriculum.concept_map(d))} concepts")
        except Exception as e:
            mark(f"map doc {d}", "failed", str(e)[:200])
    mark("all", "done")


if __name__ == "__main__":
    asyncio.run(main())
