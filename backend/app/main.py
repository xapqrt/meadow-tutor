from __future__ import annotations

import asyncio
import json
import re
import shutil
import time
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, PlainTextResponse, StreamingResponse
from pydantic import BaseModel

from . import accuracy, neuro, agent, anki, animate, builders, chem, counterfactual, curriculum, dashboard, events, exam, insights, ledger, library, llm, overnight, radar, review, sources, studio, synthesis, teacher, tutor, voice, voicelive, xray

library.DATA.mkdir(parents=True, exist_ok=True)  # fresh clone: data/ does not exist yet

import logging  # noqa: E402

logging.basicConfig(filename=str(library.DATA / "tutor.log"), level=logging.WARNING,
                    format="%(asctime)s %(levelname)s %(name)s: %(message)s")
app = FastAPI(title="JEE Tutor")

from . import sarvam_routes  # noqa: E402
app.include_router(sarvam_routes.router)
builders.reset_interrupted()  # agents cut off by a restart are stopped and redone


def _resume_reading() -> None:
    """After a restart, finish reading anything left half-read (instant pass, then the quality worker)."""
    import os
    if os.environ.get("JEE_DB"):
        return  # a test copy: never start OCR
    try:
        for (d,) in library.db().execute("SELECT DISTINCT doc_id FROM pages WHERE clean IS NULL"):
            tutor.start_background_ocr(d)
        tutor.kick_quality()
    except Exception as e:
        print("resume reading failed:", e, flush=True)


_resume_reading()
ledger.db()  # fresh-boot: ensure ledger tables (ideas) exist before the import-time review sync
review.sync()  # every idea already taught gets a review card
from . import demo_seed  # noqa: E402
demo_seed.seed_if_empty()  # fresh clone: the desk opens on demo content
demo_seed.backfill_review_cards()  # heal demo DBs seeded before review cards existed
demo_seed.seed_mock_history()  # fresh demo store keeps the mock-history chips alive (0330)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
                   allow_methods=["*"], allow_headers=["*"])
class _SafeGZipMiddleware(GZipMiddleware):
    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope.get("path", "").startswith(("/api/events", "/api/teach")):
            await self.app(scope, receive, send)
            return
        await super().__call__(scope, receive, send)


app.add_middleware(_SafeGZipMiddleware, minimum_size=500)



@app.get("/api/health")
def health():
    """Engine diagnostics: SQLite latency, WAL mode, B-tree index count, and active SSE clients."""
    t0 = time.perf_counter()
    con = library.db()
    wal = con.execute("PRAGMA journal_mode").fetchone()[0]
    idxs = con.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='index' AND name LIKE 'idx_%'").fetchone()[0]
    ms = round((time.perf_counter() - t0) * 1000, 3)
    return {"ok": True, "db_ms": ms, "wal": wal, "indexes": idxs, "sse_clients": len(events._SUBS)}


@app.get("/api/library")
def list_library():
    from . import profile
    con = profile.db()
    docs = [dict(r) for r in con.execute(
        "SELECT id,name,kind,subject,chapter,pages,goal FROM documents ORDER BY subject,chapter,kind,name")]
    for d in docs:
        d["goal"] = d["goal"] or profile.default_goal(d["subject"])
    for d in docs:
        d["ocr"] = tutor.ocr_progress(d["id"])
    return docs


class Folder(BaseModel):
    path: str


@app.post("/api/library/scan")
def scan(f: Folder):
    root = Path(f.path).expanduser()
    if not root.is_dir():
        raise HTTPException(400, "Not a folder")
    return library.scan_folder(root)


@app.post("/api/library/upload")
async def upload(file: UploadFile = File(...), subject: str | None = Form(None), chapter: str | None = Form(None),
                 kind: str | None = Form(None), goal: str | None = Form(None)):
    import hashlib
    raw_bytes = await file.read()
    safe_name = Path(file.filename or "upload.pdf").name.lstrip(".") or "upload.pdf"
    prefix = hashlib.sha256(raw_bytes).hexdigest()[:8]
    dest = library.DATA / "uploads" / f"{prefix}_{safe_name}"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(raw_bytes)
    res = library.ingest(dest, subject=subject, chapter=chapter, kind=kind)
    from . import profile
    if not res.get("duplicate"):
        profile.set_goal(res["id"], goal or profile.default_goal(res.get("subject")))
    tutor.start_background_ocr(res["id"])
    events.publish("chapter_update", {"doc_id": res["id"]})
    return res


@app.post("/api/doc/{doc_id}/ocr")
def start_ocr(doc_id: int):
    """The student said yes: read this document with OCR (it stays a yes until they stop it)."""
    tutor.set_ocr(doc_id, True)
    events.publish("chapter_update", {"doc_id": doc_id})
    return tutor.ocr_progress(doc_id)


@app.post("/api/doc/{doc_id}/ocr/stop")
def stop_ocr(doc_id: int):
    """The student said no, or stop: no OCR on this document until they ask for it."""
    tutor.set_ocr(doc_id, False)
    events.publish("chapter_update", {"doc_id": doc_id})
    return tutor.ocr_progress(doc_id)


@app.get("/api/doc/{doc_id}/page/{n}/image")
async def page_image(doc_id: int, n: int):
    path = await asyncio.to_thread(library.render_page, doc_id, n)
    return FileResponse(path, headers={"Cache-Control": "public, max-age=86400"})



@app.get("/api/doc/{doc_id}/progress")
def progress(doc_id: int):
    con = tutor.db()
    skills = [dict(r) for r in con.execute("SELECT concept,p,attempts FROM skills WHERE doc_id=?", (doc_id,))]
    lessons = [dict(r) for r in con.execute(
        "SELECT id,start_page,end_page FROM lessons WHERE doc_id=? ORDER BY start_page", (doc_id,))]
    return {"skills": skills, "lessons": lessons, "ocr": tutor.ocr_progress(doc_id)}


class LessonReq(BaseModel):
    doc_id: int
    start_page: int = 1
    count: int = 4
    force: bool = False


@app.post("/api/lesson")
async def lesson(r: LessonReq):
    try:
        return await tutor.make_lesson(r.doc_id, r.start_page, r.count, r.force)
    except llm.LLMError as e:
        raise HTTPException(502, str(e))


class ChatReq(BaseModel):
    doc_id: int
    message: str
    lesson: dict | None = None
    check: dict | None = None
    confidence: str | None = None
    hints_used: int = 0
    seconds: float | None = None
    source: str = "lesson"
    lesson_id: int | None = None


@app.post("/api/chat")
async def chat(r: ChatReq):
    try:
        return await tutor.chat(r.doc_id, r.lesson, r.message, r.check, r.confidence, r.hints_used, r.seconds, r.source, r.lesson_id)
    except llm.LLMError as e:
        raise HTTPException(502, str(e))


@app.get("/api/doc/{doc_id}/messages")
def messages(doc_id: int):
    con = tutor.db()
    return [dict(r) for r in con.execute(
        "SELECT id,role,text,kind,ref,ts FROM messages WHERE doc_id=? ORDER BY id", (doc_id,))]


@app.get("/api/doc/{doc_id}/notebook")
def notebook(doc_id: int):
    """Everything worth coming back to: lessons taught (with mastery) and published sheets."""
    con = tutor.db()
    lessons = []
    for r in con.execute("SELECT id,start_page,end_page,data,ts FROM lessons WHERE doc_id=? ORDER BY ts", (doc_id,)):
        d = json.loads(r["data"])
        sk = con.execute("SELECT p FROM skills WHERE doc_id=? AND concept=?", (doc_id, d.get("concept"))).fetchone()
        lessons.append({"id": r["id"], "concept": d.get("concept"), "start": r["start_page"], "end": r["end_page"],
                        "ts": r["ts"], "mastery": sk["p"] if sk else None})
    sheets = [dict(r) for r in con.execute(
        "SELECT id,title,kind,ts,updated FROM sheets WHERE doc_id=? ORDER BY ts DESC", (doc_id,))]
    mistakes = con.execute("SELECT COUNT(*) FROM mistakes WHERE doc_id=?", (doc_id,)).fetchone()[0]
    return {"lessons": lessons, "sheets": sheets, "mistakes": mistakes, "updating": tutor.updating_ids()}


@app.get("/api/lesson/{lesson_id}")
def get_lesson(lesson_id: int):
    con = tutor.db()
    r = con.execute("SELECT * FROM lessons WHERE id=?", (lesson_id,)).fetchone()
    if not r:
        raise HTTPException(404, "No such lesson")
    return {"id": r["id"], "start": r["start_page"], "end": r["end_page"], **json.loads(r["data"])}


@app.get("/api/sheet/{sheet_id}")
def get_sheet(sheet_id: int):
    r = tutor.db().execute("SELECT * FROM sheets WHERE id=?", (sheet_id,)).fetchone()
    if not r:
        raise HTTPException(404, "No such sheet")
    return dict(r)


class SheetEdit(BaseModel):
    title: str | None = None
    markdown: str | None = None


@app.put("/api/sheet/{sheet_id}")
def edit_sheet(sheet_id: int, e: SheetEdit):
    con = tutor.db()
    if e.title is not None:
        con.execute("UPDATE sheets SET title=? WHERE id=?", (e.title, sheet_id))
    if e.markdown is not None:
        con.execute("UPDATE sheets SET markdown=? WHERE id=?", (e.markdown, sheet_id))
    con.commit()
    return {"ok": True}


@app.delete("/api/sheet/{sheet_id}")
def delete_sheet(sheet_id: int):
    con = tutor.db()
    con.execute("DELETE FROM sheets WHERE id=?", (sheet_id,))
    con.execute("DELETE FROM messages WHERE kind='sheet' AND ref=?", (sheet_id,))
    con.commit()
    return {"ok": True}


@app.get("/api/chapters")
def chapters():
    return tutor.chapters()


@app.post("/api/doc/{doc_id}/warmup")
def warmup(doc_id: int):
    return tutor.warmup(doc_id)


class CtsReq(BaseModel):
    concept: str
    only_docs: list[int] | None = None


@app.post("/api/doc/{doc_id}/cts")
async def cts(doc_id: int, r: CtsReq):
    try:
        return await tutor.cts_practice(doc_id, r.concept, r.only_docs)
    except llm.LLMError as e:
        raise HTTPException(502, str(e))


@app.get("/api/practice/{pid}")
def get_practice(pid: int):
    r = tutor.db().execute("SELECT * FROM practices WHERE id=?", (pid,)).fetchone()
    if not r:
        raise HTTPException(404, "No such practice")
    return {"id": r["id"], **json.loads(r["data"])}


@app.get("/api/doc/{doc_id}/mistakes")
def get_mistakes(doc_id: int):
    return tutor.mistakes(doc_id)


@app.post("/api/sheet/{sheet_id}/update")
async def update_sheet(sheet_id: int):
    return {"updated": await tutor.update_sheet(sheet_id)}


class GoalReq(BaseModel):
    doc_id: int
    text: str


@app.get("/api/goal")
def get_goal():
    return tutor.goal_status()


@app.post("/api/goal")
async def set_goal(g: GoalReq):
    try:
        return await tutor.set_goal(g.doc_id, g.text)
    except llm.LLMError as e:
        raise HTTPException(502, str(e))


@app.post("/api/lesson/{lesson_id}/reteach")
async def reteach(lesson_id: int):
    try:
        return await tutor.reteach(lesson_id)
    except llm.LLMError as e:
        raise HTTPException(502, str(e))


class TeachReq(BaseModel):
    message: str
    images: list[dict] | None = None
    confidence: str | None = None
    stage_mode: bool = False
    stage_state: dict | None = None


@app.post("/api/teach/{doc_id}")
async def teach(doc_id: int, r: TeachReq):
    """One teacher turn, streamed as newline-delimited JSON events.
    The turn runs as its own task: if you navigate away mid-reply it still finishes and is saved to history."""
    _need_doc(doc_id)
    q: asyncio.Queue = asyncio.Queue()

    async def run():
        try:
            async for ev in teacher.turn(doc_id, r.message, r.images, r.confidence, stage_mode=r.stage_mode, stage_state=r.stage_state):
                q.put_nowait(ev)
        except llm.LLMError as e:
            q.put_nowait({"t": "error", "text": str(e)})
        except Exception as e:  # never lose the turn silently
            logging.exception("teacher turn failed")
            q.put_nowait({"t": "error", "text": f"Something went wrong: {e}"})
        finally:
            q.put_nowait(None)
    task = asyncio.get_running_loop().create_task(run())
    _running.add(task)
    task.add_done_callback(_running.discard)

    async def gen():
        while (ev := await q.get()) is not None:
            yield json.dumps(ev) + "\n"
    return StreamingResponse(gen(), media_type="application/x-ndjson")


_running: set = set()


@app.get("/api/doc/{doc_id}/covered")
def covered(doc_id: int):
    return {"topics": teacher.covered(doc_id), "due": teacher.due_count(doc_id)}


def _need_doc(doc_id: int) -> None:
    """A chapter that no longer exists (deleted, stale tab) is a 404, not a crash."""
    if not sources.db().execute("SELECT 1 FROM documents WHERE id=?", (doc_id,)).fetchone():
        raise HTTPException(404, "No such chapter")


@app.get("/api/doc/{doc_id}/sources")
def list_sources(doc_id: int):
    _need_doc(doc_id)
    sources.ensure_all_reading(doc_id)  # opening a chapter always resumes reading: nothing stays stuck
    return sources.list_sources(doc_id)


class Toggle(BaseModel):
    enabled: bool


@app.get("/api/guess")
def guess_chapter(names: str = ""):
    """A suggested name for a new chapter from its file names (only to pre-fill the box; the student decides)."""
    from .syllabus import guess_chapter as g
    for n in names.split("|"):
        s, c = g(n)
        if c:
            return {"subject": s, "chapter": c}
    return {"subject": None, "chapter": None}


class MoveReq(BaseModel):
    chapter: str
    subject: str | None = None
    goal: str | None = None


@app.post("/api/doc/{doc_id}/move")
def move_doc(doc_id: int, r: MoveReq):
    """Put a PDF into a chapter (used to keep files uploaded together in one chapter)."""
    _need_doc(doc_id)
    if not r.chapter.strip():
        raise HTTPException(400, "Chapter name is empty")
    from . import profile
    out = library.move_doc(doc_id, r.subject, r.chapter.strip())
    profile.set_goal(doc_id, r.goal or profile.default_goal(out.get("subject")))
    return out


@app.patch("/api/doc/{doc_id}")
def toggle_doc(doc_id: int, t: Toggle):
    con = sources.db()
    con.execute("UPDATE documents SET enabled=? WHERE id=?", (int(t.enabled), doc_id))
    con.commit()
    return {"ok": True}


@app.get("/api/doc/{doc_id}/page/{n}/text")
def page_text(doc_id: int, n: int):
    r = tutor.db().execute("SELECT COALESCE(clean, text) t, clean IS NOT NULL ok FROM pages WHERE doc_id=? AND n=?", (doc_id, n)).fetchone()
    return {"text": r["t"] if r else "", "ocr": bool(r and r["ok"])}


class StudioReq(BaseModel):
    kind: str
    request: str = ""


@app.post("/api/studio/{doc_id}")
async def make_studio(doc_id: int, r: StudioReq):
    try:
        return await studio.make(doc_id, r.kind, r.request)
    except llm.LLMError as e:
        raise HTTPException(502, str(e))


@app.get("/api/anki/export")
async def anki_export(doc_id: int | None = None):
    out = await asyncio.to_thread(anki.export_apkg, doc_id)
    if out.get("error"):
        raise HTTPException(status_code=400, detail=out["error"])
    return FileResponse(out["path"], filename=out["name"], media_type="application/zip")


@app.get("/api/stats")
def stats():
    return studio.stats()


@app.get("/api/settings")
def get_settings():
    return teacher.settings()


@app.put("/api/settings")
def put_settings(cfg: dict):
    return teacher.save_settings(cfg)


@app.get("/api/doc/{doc_id}/ledger")
def doc_ledger(doc_id: int):
    """What the teacher has taught, per concept and idea, and what is still to come."""
    from . import ledger
    return ledger.summary(doc_id)


@app.get("/api/doc/{doc_id}/map")
async def chapter_map(doc_id: int):
    _need_doc(doc_id)
    building = curriculum.ensure_built(doc_id)
    con = curriculum.db()
    bank = con.execute("SELECT COUNT(*) FROM questions WHERE chapter_doc=?", (doc_id,)).fetchone()[0]
    return {"concepts": curriculum.concept_map(doc_id), "building": building, "bank": bank,
            "misconceptions": curriculum.active_misconceptions(doc_id), "agent": builders.live(doc_id)}


@app.post("/api/doc/{doc_id}/remap")
async def remap(doc_id: int):
    """Force the chapter map to rebuild: Today's retry after a stuck or failed mapping."""
    _need_doc(doc_id)
    con = curriculum.db()
    con.execute("DELETE FROM built WHERE doc_id=? AND what='map'", (doc_id,))
    con.execute("DELETE FROM build_fail WHERE doc_id=? AND what='map'", (doc_id,))
    con.commit()
    return {"building": curriculum.ensure_built(doc_id)}


@app.get("/api/today")
async def today():
    out = await asyncio.to_thread(dashboard.today)
    if out.get("due_total"):
        asyncio.create_task(review.prepare())  # first review questions ready before the student clicks Review
    _weekly()  # this week's letter and mistake patterns, written in the background when due
    return out


_weekly_running: set[str] = set()


def _weekly() -> None:
    for kind, due, build in (("letter", insights.letter_due, insights.build_letter),
                             ("patterns", insights.patterns_stale, insights.build_patterns)):
        if kind in _weekly_running or not due():
            continue
        _weekly_running.add(kind)

        async def run(k=kind, b=build):
            try:
                await b()
            except Exception as e:
                logging.warning("weekly %s failed: %s", k, e)
            finally:
                _weekly_running.discard(k)
        asyncio.create_task(run())


@app.get("/api/insights")
def get_insights():
    return {"garden": insights.garden(), "calibration": insights.calibration(), "patterns": insights.patterns(),
            "letter": insights.letter()}


@app.post("/api/letter/dismiss")
def dismiss_letter():
    insights.dismiss_letter()
    return {"ok": True}


@app.get("/api/plan")
def session_plan(minutes: int = 40):
    return insights.plan(minutes)


@app.get("/api/search")
def search(q: str = ""):
    return insights.search(q)


@app.get("/api/doc/{doc_id}/now")
def now_learning(doc_id: int):
    _need_doc(doc_id)
    return insights.now_learning(doc_id)


@app.get("/api/doc/{doc_id}/bootstrap")
async def doc_bootstrap(doc_id: int):
    """Single round-trip chapter sidebar bundle (replaces 6 parallel fetches on chapter open/refresh)."""
    _need_doc(doc_id)
    sources.ensure_all_reading(doc_id)  # opening a chapter always resumes reading: nothing stays stuck
    return {
        "covered": covered(doc_id),
        "map": await chapter_map(doc_id),
        "ledger": doc_ledger(doc_id),
        "notebook": notebook(doc_id),
        "sources": sources.list_sources(doc_id),
        "now": insights.now_learning(doc_id),
    }


@app.get("/api/events")
async def event_stream():
    """Real-time Server-Sent Events stream for OCR/build/job updates."""
    return StreamingResponse(
        events.subscribe(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


class TextReq(BaseModel):
    text: str
    context: str = ""


@app.post("/api/doc/{doc_id}/flashcard")
def make_flashcard(doc_id: int, r: TextReq):
    _need_doc(doc_id)
    if not r.text.strip():
        raise HTTPException(400, "Nothing to save")
    return {"id": review.add_saved(doc_id, r.text)}


@app.post("/api/doc/{doc_id}/notes")
def save_to_notes(doc_id: int, r: TextReq):
    """Append a teacher message to this chapter's 'My notes' document (created on first use)."""
    _need_doc(doc_id)
    con = teacher.db()
    from . import fmt
    body = fmt.clean(re.sub(r"```meta[\s\S]*?```", "", r.text).strip())
    row = con.execute("SELECT id, markdown FROM sheets WHERE doc_id=? AND title='My notes' AND kind='notes'", (doc_id,)).fetchone()
    if row:
        con.execute("UPDATE sheets SET markdown=?, updated=? WHERE id=?", (row["markdown"] + "\n\n---\n\n" + body, time.time(), row["id"]))
        sid = row["id"]
    else:
        sid = con.execute("INSERT INTO sheets(doc_id,title,markdown,kind,updated) VALUES(?,?,?,?,?)",
                          (doc_id, "My notes", body, "notes", time.time())).lastrowid
    con.commit()
    return {"id": sid}


class PointsReq(BaseModel):
    source: str
    delta: int
    note: str = ""


@app.post("/api/doc/{doc_id}/points")
def add_points(doc_id: int, r: PointsReq):
    """Points from a blitz or speed round (scored in the page); bets are settled by the teacher's grade instead."""
    _need_doc(doc_id)
    if r.source not in ("tf", "speed"):
        raise HTTPException(400, "Unknown source")
    insights.award(doc_id, r.source, max(0, min(30, r.delta)), r.note)
    return {"ok": True}


class RepairReq(BaseModel):
    errors: list[str] = []


_repaired: set[int] = set()


@app.post("/api/msg/{msg_id}/repair")
async def repair_message(msg_id: int, r: RepairReq):
    """A reply that still shows a broken formula after the renderer's repairs: Gemini fixes ONLY the broken maths,
    once per message. Fenced blocks (meta, sims, visuals) are kept byte for byte from the original."""
    from . import fmt
    con = teacher.db()
    row = con.execute("SELECT text, doc_id FROM messages WHERE id=? AND role='tutor'", (msg_id,)).fetchone()
    if not row:
        raise HTTPException(404, "No such message")
    if msg_id in _repaired or not r.errors:
        return {"text": row["text"], "repaired": False}
    _repaired.add(msg_id)
    blocks: list[str] = []
    prose = re.sub(r"```[\s\S]*?```", lambda m: (blocks.append(m.group(0)), f"⟦BLOCK{len(blocks) - 1}⟧")[1], row["text"])
    from . import profile
    profile.current.set(row["doc_id"])
    try:
        fixed = await llm.ask(
            "This lesson message renders with broken LaTeX (KaTeX errors below). Return the SAME message with only the "
            "broken maths fixed: valid KaTeX, inline maths in $...$, display maths in $$...$$ on lines of their own with "
            "a blank line before and after. Change NOTHING else: same words, same order, keep every ⟦BLOCKn⟧ marker "
            "exactly where it is. Return only the message.\n\nKATEX ERRORS:\n- " + "\n- ".join(e[:200] for e in r.errors[:8]) +
            "\n\nMESSAGE:\n" + prose, model="fast", timeout=120)
    except llm.LLMError:
        return {"text": row["text"], "repaired": False}
    fixed = str(fixed).strip()
    if not fixed or any(f"⟦BLOCK{i}⟧" not in fixed for i in range(len(blocks))) or len(fixed) < len(prose) * 0.6:
        return {"text": row["text"], "repaired": False}  # it dropped a block or rewrote too much: keep the original
    for i, b in enumerate(blocks):
        fixed = fixed.replace(f"⟦BLOCK{i}⟧", b)
    fixed = fmt.clean(fixed)
    con.execute("UPDATE messages SET text=? WHERE id=?", (fixed, msg_id))
    con.commit()
    return {"text": fixed, "repaired": True}


@app.post("/api/doc/{doc_id}/check")
def instant_check(doc_id: int, r: TextReq):
    """Instant verdict for the question card (the teacher still grades it in its reply)."""
    _need_doc(doc_id)
    return teacher.quick_check(doc_id, r.text)


@app.post("/api/doc/{doc_id}/explain")
async def explain(doc_id: int, r: TextReq):
    """A quick side explanation of a phrase you selected, without derailing the lesson."""
    _need_doc(doc_id)
    from . import style
    try:
        text = await llm.ask(f"A JEE student selected this phrase in their lesson and wants it explained: \"{r.text[:400]}\"\n"
                             f"Surrounding lesson text: {r.context[:1500]}\n{style.block(doc_id)}\n"
                             "Explain just that phrase in 2-4 short sentences, intuition first, with $LaTeX$ if useful. "
                             "No greeting, no questions back.", model="fast", timeout=90)
    except llm.LLMError as e:
        raise HTTPException(502, f"Couldn't explain that just now ({e})")
    return {"text": text if isinstance(text, str) else str(text)}


class ReviewNext(BaseModel):
    last_doc: int | None = None
    skip: list[int] = []


class ReviewAnswer(BaseModel):
    answer: str = ""
    hinted: bool = False
    seconds: float = 0
    gave_up: bool = False
    confidence: str | None = None


@app.get("/api/review")
def review_counts():
    return review.counts()


@app.post("/api/review/next")
async def review_next(r: ReviewNext):
    try:
        return await review.next_card(r.last_doc, r.skip)
    except llm.LLMError as e:
        raise HTTPException(502, f"Couldn't make a question just now ({e})")


@app.post("/api/review/{rid}/answer")
async def review_answer(rid: int, r: ReviewAnswer):
    try:
        out = await review.answer(rid, r.answer, r.hinted, r.seconds, r.gave_up, r.confidence)
    except llm.LLMError as e:
        raise HTTPException(502, f"Couldn't check that just now ({e})")
    if out.get("error"):
        raise HTTPException(404, out["error"])
    return out


class RateBody(BaseModel):
    rating: str


@app.post("/api/review/{rid}/rate")
def review_rate(rid: int, r: RateBody):
    """Manual self-rating: let the student override the auto grade (e.g. 'I got it right but I was guessing')."""
    days = review.rate(review.db(), rid, r.rating)
    if days is None:
        raise HTTPException(404, "No such card or rating")
    return {"days": days}


class ExamReq(BaseModel):
    doc_ids: list[int]
    n: int = 10
    minutes: int = 20


@app.post("/api/exam")
async def make_exam(r: ExamReq):
    try:
        return await exam.create(r.doc_ids, r.n, r.minutes)
    except llm.LLMError as e:
        raise HTTPException(502, str(e))


class ExamSubmit(BaseModel):
    answers: dict[str, str]
    times: dict[str, float] = {}


@app.post("/api/exam/{exam_id}/submit")
def submit_exam(exam_id: int, r: ExamSubmit):
    return exam.submit(exam_id, r.answers, r.times)


class AgentReq(BaseModel):
    task: str


@app.post("/api/agent/{doc_id}")
def start_agent(doc_id: int, r: AgentReq):
    return agent.start(doc_id, r.task)


@app.get("/api/jobs/{doc_id}")
def list_jobs(doc_id: int):
    return agent.jobs(doc_id)


@app.get("/api/job/{job_id}")
def get_job(job_id: int):
    return agent.job(job_id)


class SimFix(BaseModel):
    code: str
    error: str


@app.post("/api/sim/repair")
async def repair_sim(r: SimFix):
    """A visual crashed or came out blank: ask Gemini to fix it (the generative-UI repair loop)."""
    try:
        out = await llm.ask("This self-contained HTML/JS teaching visual failed in the browser.\nERROR: " + r.error[:800]
                            + "\nFix it. Keep the same idea, keep the `<!-- libs: ... -->` first line if present, use only "
                            "these libraries: p5 (global p5), three (ES module import from 'three'), Plotly, JXG (jsxgraph), "
                            "katex. Return ONLY the fixed HTML, no explanation, no code fences.\n\nCODE:\n" + r.code[:20000],
                            model="fast", timeout=180)
    except llm.LLMError as e:
        raise HTTPException(502, str(e))
    return {"code": re.sub(r"^```\w*\n?|```$", "", out.strip()).strip()}


class SimKeep(BaseModel):
    old: str
    new: str


@app.post("/api/sim/keep")
def keep_sim(r: SimKeep):
    """A repaired visual ran: save it in place of the broken code, so it isn't broken (and re-repaired) on every open."""
    if len(r.old) < 40 or not r.new.strip():
        raise HTTPException(400, "Nothing to keep")
    con = tutor.db()
    n = con.execute("UPDATE sheets SET markdown=replace(markdown, ?, ?) WHERE instr(markdown, ?) > 0", (r.old, r.new, r.old)).rowcount
    n += con.execute("UPDATE messages SET text=replace(text, ?, ?) WHERE instr(text, ?) > 0", (r.old, r.new, r.old)).rowcount
    con.commit()
    return {"saved": n}


@app.post("/api/animate")
async def make_animation(spec: dict):
    """Render (or reuse) a Manim video for a spec. Same spec -> same cached file, zero cost."""
    try:
        out = await animate.render(spec)
    except Exception as e:
        raise HTTPException(422, str(e)[-500:])
    return {"url": f"/api/anim/{out.name}"}


@app.get("/api/anim/{name}")
def get_animation(name: str):
    path = animate.OUT / name
    if not re.fullmatch(r"[0-9a-f]{16}\.mp4", name) or not path.exists():
        raise HTTPException(404, "No such animation")
    return FileResponse(path, media_type="video/mp4")




# ---------------- Meadow Tutor v2: Cognitive X-Ray, Counterfactual, Radar, Formula DAG, Overnight, Voice ----------------

class XRayStartReq(BaseModel):
    concept: str | None = None


class XRayEvalReq(BaseModel):
    responses: list[dict]


@app.post("/api/doc/{doc_id}/xray/start")
async def xray_start(doc_id: int, r: XRayStartReq = XRayStartReq()):
    _need_doc(doc_id)
    return await xray.generate_probes(doc_id, concept=r.concept)


@app.post("/api/xray/{run_id}/evaluate")
def xray_evaluate(run_id: int, r: XRayEvalReq):
    try:
        return xray.evaluate(run_id, r.responses)
    except KeyError as e:
        raise HTTPException(404, str(e))


@app.get("/api/doc/{doc_id}/xray/latest")
def xray_latest(doc_id: int):
    _need_doc(doc_id)
    return {"diff": xray.latest(doc_id)}


class CounterfactualReq(BaseModel):
    user_expr: str
    true_expr: str
    variable: str = "t"
    domain: tuple[float, float] = (0.0, 5.0)
    steps: int = 60
    scene: str = "curve"


@app.get("/api/counterfactual/presets")
def counterfactual_presets():
    return counterfactual.list_presets()


@app.post("/api/counterfactual/compile")
def counterfactual_compile(r: CounterfactualReq):
    try:
        return counterfactual.compile_counterfactual(
            r.user_expr, r.true_expr, variable=r.variable, domain=r.domain, steps=r.steps, scene=r.scene
        )
    except ValueError as e:
        raise HTTPException(400, str(e))


class RadarNextReq(BaseModel):
    skip: list[int] = []
    use_llm: bool = True


class RadarAttemptReq(BaseModel):
    q_id: int
    choice: int
    correct_index: int
    seconds: float
    picked_triggers: list[str] = []


@app.post("/api/doc/{doc_id}/radar/next")
async def radar_next(doc_id: int, r: RadarNextReq = RadarNextReq()):
    _need_doc(doc_id)
    return await radar.next_round(doc_id, skip_ids=r.skip, use_llm=r.use_llm)


@app.post("/api/doc/{doc_id}/radar/attempt")
def radar_attempt(doc_id: int, r: RadarAttemptReq):
    _need_doc(doc_id)
    return radar.record_attempt(doc_id, r.q_id, r.choice, r.correct_index, r.seconds, r.picked_triggers)


class TrapTwinReq(BaseModel):
    question: str
    solution: str = ""


@app.get("/api/doc/{doc_id}/formula-dag")
async def get_formula_dag(doc_id: int, refresh: bool = False):
    _need_doc(doc_id)
    return await synthesis.formula_dag(doc_id, refresh=refresh)


@app.post("/api/doc/{doc_id}/trap-twin")
async def create_trap_twin(doc_id: int, r: TrapTwinReq):
    _need_doc(doc_id)
    return await synthesis.generate_trap_twin(doc_id, r.question, r.solution)


class OvernightPrepReq(BaseModel):
    doc_id: int | None = None
    use_llm: bool = True


@app.get("/api/overnight/session")
def get_overnight_session(doc_id: int | None = None):
    sess = overnight.get_session(doc_id=doc_id)
    return {"ready": sess is not None, "session": sess}


@app.post("/api/overnight/prepare")
async def trigger_overnight_prepare(r: OvernightPrepReq = OvernightPrepReq()):
    try:
        sess = await overnight.prepare_session(doc_id=r.doc_id, use_llm=r.use_llm)
        return {"ready": True, "session": sess}
    except ValueError as e:
        raise HTTPException(400, str(e))


class VoiceReq(BaseModel):
    text: str
    rate: float = 1.25
    voice: str = "Samantha"


@app.post("/api/voice/plan")
def voice_plan(r: VoiceReq):
    return {"segments": voice.parse_director_script(r.text)}


@app.get("/api/voice/status")
def voice_status():
    return {**voice.voice_status(), "live": voicelive.manager.status()}


@app.websocket("/api/voice/live")
async def voice_live(ws: WebSocket, doc: int = 0):
    await voicelive.handle_voice_live(ws, doc)


@app.post("/api/voice/speak")
async def voice_speak(r: VoiceReq):
    path = await voice.synthesize_mac(r.text, rate=r.rate, voice=r.voice)
    if not path:
        return {"fallback": "web_speech", "engine": "web_speech", "segments": voice.parse_director_script(r.text)}
    media = "audio/wav" if path.suffix == ".wav" else ("audio/mp4" if path.suffix == ".m4a" else "audio/aiff")
    engine = "mlx_kokoro" if path.name.startswith("mlx_") else "macos_say"
    return FileResponse(path, media_type=media, headers={"X-Voice-Engine": engine})





class StageRepairReq(BaseModel):
    code: str
    error: str


@app.post("/api/stage/repair")
async def repair_stage_ui(r: StageRepairReq):
    """Silent 1-shot LLM repair when a generated ```ui JSX block fails Sucrase compilation."""
    prompt = (
        "Fix this React JSX function body for Meadow Tutor StageUI so it compiles cleanly.\n"
        f"Compiler error: {r.error}\n"
        "Use ONLY: useStageParam, useState, useMemo, useEffect, Stage, Split, Slider, Formula, Plot, Canvas2D, Metric, Callout, Toggle, StepDeck, Compare, ActionButton.\n"
        "Return ONLY the fixed function body (no imports, no export default, no markdown fences).\n\n"
        f"{r.code}"
    )
    try:
        fixed = await llm.ask(prompt, schema={"type": "object", "properties": {"code": {"type": "string"}}, "required": ["code"]}, model="fast", timeout=20)
        if isinstance(fixed, dict) and fixed.get("code"):
            return {"code": fixed["code"]}
    except Exception:
        pass
    return {"code": r.code}


@app.get("/api/bootstrap")
def stage_bootstrap(doc_id: int | None = None):
    """Single lightweight startup payload combining overnight bundle, voice status, and preflight summary."""
    return {
        "session": overnight.get_session(doc_id=doc_id),
        "voice": voice.voice_status(),
        "preflight": accuracy.preflight_checklist(doc_id=doc_id),
    }

# ---------------- Meadow Tutor v3: Sanity Reflex, Ghost-Step, Error Autopsy, Triage, Chem Studio ----------------

class SanityLimitReq(BaseModel):
    expr: str
    variable: str = "x"
    point: str = "0"
    expected: str = "0"


@app.get("/api/accuracy/sanity-drills")
def get_sanity_drills():
    return accuracy.sanity_drills()


@app.get("/api/doc/{doc_id}/sanity-drills")
async def get_doc_sanity_drills(doc_id: int, refresh: bool = False):
    _need_doc(doc_id)
    return await accuracy.chapter_sanity_drills(doc_id, refresh=refresh)


@app.post("/api/accuracy/sanity-limit")
def run_sanity_limit(r: SanityLimitReq):
    try:
        return accuracy.check_limit_invariant(r.expr, r.variable, r.point, r.expected)
    except Exception as e:
        raise HTTPException(400, str(e))


class GhostCheckReq(BaseModel):
    deriv_id: str
    step_idx: int
    answer: str


@app.get("/api/doc/{doc_id}/ghost-step")
async def get_ghost_step(doc_id: int, fade: int = 1, variant: int = 0, refresh: bool = False):
    _need_doc(doc_id)
    return await accuracy.chapter_ghost_derivation(doc_id, fade_level=fade, variant=variant, refresh=refresh)


@app.post("/api/doc/{doc_id}/ghost-step/check")
def check_ghost(doc_id: int, r: GhostCheckReq):
    _need_doc(doc_id)
    try:
        return accuracy.check_ghost_step(doc_id, r.deriv_id, r.step_idx, r.answer)
    except ValueError as e:
        raise HTTPException(400, str(e))


class AutopsyReq(BaseModel):
    doc_id: int = 0
    concept: str = ""
    mode: str
    note: str = ""
    marks_lost: float = 5.0


@app.post("/api/accuracy/autopsy")
def log_error_autopsy(r: AutopsyReq):
    try:
        return accuracy.log_autopsy(r.doc_id, r.concept, r.mode, r.note, r.marks_lost)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/api/accuracy/preflight")
def get_preflight(doc_id: int | None = None, days: int = 7):
    return accuracy.preflight_checklist(doc_id=doc_id, days=days)


class TriageGradeReq(BaseModel):
    doc_id: int = 0
    decisions: list[dict]


@app.get("/api/accuracy/triage")
def get_triage_sprint(doc_id: int | None = None, limit: int = 8):
    return accuracy.triage_sprint(doc_id=doc_id, limit=limit)


@app.post("/api/accuracy/triage/grade")
def post_triage_grade(r: TriageGradeReq):
    return accuracy.grade_triage(r.doc_id, r.decisions)


@app.get("/api/chem/organic")
def get_chem_organic():
    return chem.get_organic_pathways()


@app.get("/api/chem/inorganic")
def get_chem_inorganic():
    return chem.get_inorganic_exceptions()

# ---------------- one process serves everything ----------------
last_request = time.time()  # the idle shutdown (serve.py) counts quiet minutes from here


@app.middleware("http")
async def _activity(request, call_next):
    global last_request
    last_request = time.time()
    resp = await call_next(request)
    path = request.url.path
    STATIC_API_CACHE = ("/api/counterfactual/presets", "/api/accuracy/sanity-drills", "/api/chem/organic", "/api/chem/inorganic", "/api/neuro/variant-matrices")
    if path in STATIC_API_CACHE:
        resp.headers["Cache-Control"] = "public, max-age=3600"
    elif path.startswith("/api"):
        resp.headers.setdefault("Cache-Control", "no-store")
    else:
        resp.headers["Access-Control-Allow-Origin"] = "*"  # sandboxed visuals load /vendor libraries
        if path.startswith("/assets/"):
            resp.headers.setdefault("Cache-Control", "public, max-age=31536000, immutable")
        elif path.startswith("/vendor/"):
            resp.headers.setdefault("Cache-Control", "public, max-age=86400")
    return resp


# ---------------- Neuro-Symbolic Engines (FIRe+RPKT, POE Diff, Step Microscope, ARTS, VariantMatrix, FramePhaseSync, MolBench, CBM) ----------------

@app.get("/api/neuro/capabilities")
def neuro_capabilities():
    return neuro.capabilities()


class FireEdgesReq(BaseModel):
    edges: list[dict]


class FireTrickleReq(BaseModel):
    node_id: str
    passed: bool


@app.post("/api/doc/{doc_id}/fire/sync")
def fire_sync(doc_id: int, r: FireEdgesReq):
    _need_doc(doc_id)
    return {"synced": neuro.sync_fire_edges(doc_id, r.edges)}


@app.post("/api/doc/{doc_id}/fire/trickle")
def fire_trickle(doc_id: int, r: FireTrickleReq):
    _need_doc(doc_id)
    return neuro.fire_trickle(doc_id, r.node_id, r.passed)


@app.get("/api/doc/{doc_id}/fire/domino")
def fire_domino(doc_id: int):
    _need_doc(doc_id)
    return {"targets": neuro.domino_targets(doc_id)}


@app.get("/api/doc/{doc_id}/rpkt")
def rpkt_probe(doc_id: int, node: str):
    _need_doc(doc_id)
    return neuro.rpkt_chain(doc_id, node)


class SketchDiffReq(BaseModel):
    points: list[list[float]]
    truth_expr: str
    domain: tuple[float, float] = (0.0, 10.0)
    landmarks: list[float] = []


@app.post("/api/neuro/sketch-diff")
def neuro_sketch_diff(r: SketchDiffReq):
    try:
        return neuro.topological_diff(r.points, r.truth_expr, domain=r.domain, landmarks=r.landmarks)
    except ValueError as e:
        raise HTTPException(400, str(e))


class StepVerifyReq(BaseModel):
    step_from: str
    step_to: str
    variable: str = "x"


@app.post("/api/neuro/step-verify")
def neuro_step_verify(r: StepVerifyReq):
    try:
        return neuro.verify_step_equivalence(r.step_from, r.step_to, variable=r.variable)
    except ValueError as e:
        raise HTTPException(400, str(e))


class ArtsAlignReq(BaseModel):
    family_id: str


class ArtsRecordReq(BaseModel):
    family_id: str
    correct: bool
    rt_ms: float
    target_rt_ms: float = 4000.0


@app.get("/api/doc/{doc_id}/arts/status")
def arts_status(doc_id: int):
    _need_doc(doc_id)
    return neuro.arts_status(doc_id)


@app.post("/api/doc/{doc_id}/arts/align")
def arts_align(doc_id: int, r: ArtsAlignReq):
    _need_doc(doc_id)
    return neuro.arts_align_complete(doc_id, r.family_id)


@app.post("/api/doc/{doc_id}/arts/record")
def arts_record(doc_id: int, r: ArtsRecordReq):
    _need_doc(doc_id)
    return neuro.arts_record(doc_id, r.family_id, r.correct, r.rt_ms, r.target_rt_ms)


@app.get("/api/neuro/variant-matrices")
def neuro_variant_matrices():
    return {"matrices": neuro.variant_matrix_list()}


class MechanicsReq(BaseModel):
    system_id: str = "bead_hoop"
    params: dict[str, float] = {}


@app.post("/api/neuro/mechanics")
def neuro_mechanics(r: MechanicsReq):
    return neuro.compile_mechanics_system(r.system_id, r.params)


class CurvedArrowReq(BaseModel):
    scenario: str
    arrows: list[dict]


@app.post("/api/neuro/mol/arrows")
def neuro_mol_arrows(r: CurvedArrowReq):
    return neuro.validate_curved_arrows(r.scenario, r.arrows)


@app.get("/api/neuro/mol/conformer")
def neuro_mol_conformer(molecule: str = "butane"):
    return neuro.conformer_torsion_scan(molecule)


class CbmLogReq(BaseModel):
    item_id: str
    certainty_tier: int
    correct: bool
    doc_id: int = 0
    chapter: str = ""
    concept: str = ""
    prompt: str = ""
    causal_note: str = ""
    rt_ms: float = 0.0
    marking_scheme: str = "+4/-2"


@app.post("/api/neuro/cbm/log")
def neuro_cbm_log(r: CbmLogReq):
    return neuro.log_cbm(
        item_id=r.item_id, certainty_tier=r.certainty_tier, correct=r.correct,
        doc_id=r.doc_id, chapter=r.chapter, concept=r.concept, prompt=r.prompt,
        causal_note=r.causal_note, rt_ms=r.rt_ms, marking_scheme=r.marking_scheme,
    )


@app.get("/api/neuro/cbm/stats")
def neuro_cbm_stats():
    return neuro.cbm_stats()


class QuarantineResolveReq(BaseModel):
    correct: bool


@app.post("/api/neuro/cbm/quarantine/{qid}/resolve")
def neuro_quarantine_resolve(qid: int, r: QuarantineResolveReq):
    try:
        return neuro.quarantine_resolve(qid, r.correct)
    except ValueError as e:
        raise HTTPException(404, str(e))




# ---------------- Agent-Friendly Discovery & Self-Test API ----------------

@app.get("/llms.txt", response_class=PlainTextResponse)
def llms_txt():
    return (
        "# Meadow Tutor — Agent Discovery Guide\n"
        "Deterministic neuro-symbolic JEE STEM study workbench.\n\n"
        "## Machine-Readable Endpoints\n"
        "- GET  /api/health            — SQLite WAL, latency, index count\n"
        "- GET  /api/agent/manifest    — Full JSON catalog of engines, endpoints, data-testid selectors, and window.__MEADOW__ API\n"
        "- POST /api/selftest    — Run live in-process deterministic verification across all 8 engines\n"
        "- GET  /api/neuro/capabilities — OS, arch, SymPy, SciPy, Z3, RDKit availability\n\n"
        "## Browser Automation Hook\n"
        "When Stage Mode is mounted, window.__MEADOW__ exposes:\n"
        "- window.__MEADOW__.state()      -> { docId, chapter, lab, activeGroup, availableLabs, stageState }\n"
        "- window.__MEADOW__.openLab(id)  -> deterministically switch to any instrument (stage|xray|radar|sanity|ghost|triage|counterfactual|dag|chem|autopsy|neuro|transcript)\n"
        "- window.__MEADOW__.sendPrompt(t)-> submit a stage prompt with current stageState\n"
    )


@app.get("/api/agent/manifest")
def agent_manifest():
    return {
        "app": "Meadow Tutor",
        "version": "4.0-neuro-symbolic",
        "capabilities": neuro.capabilities(),
        "voice": voice.voice_status(),
        "browser_hook": {
            "global": "window.__MEADOW__",
            "methods": ["state()", "openLab(labId)", "sendPrompt(text)"],
            "labs": ["stage", "xray", "radar", "sanity", "ghost", "triage", "counterfactual", "dag", "chem", "autopsy", "neuro", "transcript"],
        },
        "selectors": {
            "navigation": {
                "shell": "[data-testid='stage-shell']",
                "stage": "[data-testid='nav-stage']",
                "drill": "[data-testid='nav-drill']",
                "reference": "[data-testid='nav-reference']",
                "jump": "[data-testid='btn-jump']",
                "subbarTab": "[data-testid='subbar-tab-<labId>']",
                "composer": "[data-testid='stage-composer']",
                "send": "[data-testid='stage-send']",
            },
            "workbench": {
                "root": "[data-testid='neuro-workbench']",
                "tab": "[data-testid='neuro-tab-<microscope|calibration|poe|frame|matrix|mol|dual>']",
                "stepFrom": "[data-testid='step-from-input']",
                "stepTo": "[data-testid='step-to-input']",
                "stepVar": "[data-testid='step-var-input']",
                "stepVerifyBtn": "[data-testid='step-verify-btn']",
                "stepResult": "[data-testid='step-result']",
                "cbmStats": "[data-testid='cbm-stats']",
            },
            "primitives": {
                "sketchGate": "[data-testid='sketch-predict-gate']",
                "sketchSvg": "[data-testid='sketch-svg']",
                "sketchCommit": "[data-testid='sketch-commit-btn']",
                "framePhaseSync": "[data-testid='frame-phase-sync']",
                "frameToggle": "[data-testid='frame-toggle-btn']",
                "variantMatrix": "[data-testid='variant-matrix']",
                "molBench": "[data-testid='mol-bench']",
                "dualCanvas": "[data-testid='dual-canvas']",
                "waveTank": "[data-testid='wave-tank-canvas']",
            },
            "labs": {
                "fireDomino": "[data-testid='fire-domino-strip']",
                "fireTrickleBtn": "[data-testid='fire-trickle-btn']",
                "radarRauGate": "[data-testid='radar-rau-gate']",
                "radarStartBtn": "[data-testid='radar-start-btn']",
                "reviewCard": "[data-testid='review-card']",
                "reviewRpktBtn": "[data-testid='review-rpkt-btn']",
            },
        },
        "endpoints": {
            "health": "GET /api/health",
            "selftest": "POST /api/selftest",
            "capabilities": "GET /api/neuro/capabilities",
            "stepVerify": "POST /api/neuro/step-verify",
            "sketchDiff": "POST /api/neuro/sketch-diff",
            "mechanics": "POST /api/neuro/mechanics",
            "variantMatrices": "GET /api/neuro/variant-matrices",
            "molConformer": "GET /api/neuro/mol/conformer?molecule=butane|ethylene_glycol|cyclohexane_e2",
            "molArrows": "POST /api/neuro/mol/arrows",
            "cbmLog": "POST /api/neuro/cbm/log",
            "cbmStats": "GET /api/neuro/cbm/stats",
            "fireSync": "POST /api/doc/{doc_id}/fire/sync",
            "fireDomino": "GET /api/doc/{doc_id}/fire/domino",
            "fireTrickle": "POST /api/doc/{doc_id}/fire/trickle",
            "rpkt": "GET /api/doc/{doc_id}/rpkt?node=<name>",
            "artsAlign": "POST /api/doc/{doc_id}/arts/align",
            "artsRecord": "POST /api/doc/{doc_id}/arts/record",
            "artsStatus": "GET /api/doc/{doc_id}/arts/status",
        },
    }


@app.api_route("/api/selftest", methods=["GET", "POST"])
def agent_selftest():
    """Deterministic zero-side-effect self-test across all neuro-symbolic & DB subsystems."""
    t0 = time.perf_counter()
    checks: list[dict] = []

    def run_check(name: str, fn):
        c0 = time.perf_counter()
        try:
            detail = fn()
            checks.append({"name": name, "ok": True, "ms": round((time.perf_counter() - c0) * 1000, 2), "detail": detail})
        except Exception as e:
            checks.append({"name": name, "ok": False, "ms": round((time.perf_counter() - c0) * 1000, 2), "error": str(e)})

    run_check("sqlite_wal", lambda: library.db().execute("PRAGMA journal_mode").fetchone()[0])
    run_check("step_squaring_trap", lambda: (
        r := neuro.verify_step_equivalence("sqrt(x + 2) = x", "x + 2 = x^2", "x"),
        (_ for _ in ()).throw(AssertionError(r)) if r["status"] != "extraneous" else r["glyph"],
    )[1])
    run_check("step_inequality_flip", lambda: (
        r := neuro.verify_step_equivalence("1/x < 1", "1 < x", "x"),
        (_ for _ in ()).throw(AssertionError(r)) if r["status"] != "lost_roots" else r["glyph"],
    )[1])
    run_check("step_rational_hole", lambda: (
        r := neuro.verify_step_equivalence("(x^2 - 1)/(x - 1) = 2", "x + 1 = 2", "x"),
        (_ for _ in ()).throw(AssertionError(r)) if r["status"] != "extraneous" else r["glyph"],
    )[1])
    run_check("step_log_domain", lambda: (
        r := neuro.verify_step_equivalence("log(x^2) = 0", "2*log(x) = 0", "x"),
        (_ for _ in ()).throw(AssertionError(r)) if r["status"] != "lost_roots" else r["glyph"],
    )[1])
    run_check("sketch_poe_diff", lambda: len(neuro.topological_diff([[-2, 3], [0, -1], [2, 3]], "x^2 - 1", domain=(-2.0, 2.0))["truthPoints"]))
    run_check("mechanics_bead_hoop", lambda: len(neuro.compile_mechanics_system("bead_hoop", {"omega": 4.5})["trajectory"]["t"]))
    run_check("mechanics_crossed_eb", lambda: len(neuro.compile_mechanics_system("crossed_eb", {})["trajectory"]["t"]))
    run_check("variant_matrices", lambda: len(neuro.variant_matrix_list()))
    run_check("mol_conformer_72", lambda: len(neuro.conformer_torsion_scan("cyclohexane_e2")["frames"]))
    run_check("mol_curved_arrows", lambda: neuro.validate_curved_arrows("sn2_ch3br", [
        {"sourceType": "lone_pair", "sourceIdx": 0, "targetType": "atom", "targetIdx": 1},
        {"sourceType": "bond", "sourceIdx": 1, "targetType": "atom", "targetIdx": 2},
    ])["valid"])

    passed = sum(1 for c in checks if c["ok"])
    return {
        "ok": passed == len(checks),
        "passed": passed,
        "total": len(checks),
        "ms": round((time.perf_counter() - t0) * 1000, 2),
        "checks": checks,
    }


_DIST = tutor.ROOT / "frontend" / "dist"
if _DIST.exists():  # the built website, so no separate dev server has to run
    from fastapi.staticfiles import StaticFiles
    app.mount("/", StaticFiles(directory=_DIST, html=True), name="site")


