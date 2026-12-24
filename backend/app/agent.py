"""Agent mode: big jobs ("full notes with worked examples and every CTS problem solved") run as a real
multi-step `agy` agent with tools, locked to a scratch folder holding the student's material.
Its steps stream into the app; the finished OUTPUT.md becomes a document in the notebook.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import signal
import shutil
import threading
import time
from pathlib import Path

from . import fmt, library, curriculum, llm, teacher, tutor

ROOT = tutor.ROOT
JOBS = ROOT / "data" / "agent"
PY = ROOT / "backend" / ".venv" / "bin" / "python"
if not PY.exists():
    PY = Path(shutil.which("python3") or "python3")  # fresh clone: no backend venv yet
SCHEMA = """CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, doc_id INTEGER, task TEXT, status TEXT,
  steps TEXT, sheet_id INTEGER, error TEXT, ts REAL, done_ts REAL);"""


def _init_agent(con):
    con.executescript(SCHEMA)
    try:  # 'notes' = a job the student gave; 'build' = background chapter work (shown in the Notebook, not the chat)
        con.execute("ALTER TABLE jobs ADD COLUMN kind TEXT DEFAULT 'notes'")
    except Exception:
        pass


def db():
    return library.db_init("agent", _init_agent, teacher.db)


def _workspace(job_id: int, doc_id: int) -> Path:
    """Copy everything the agent may read into its own folder (it cannot see the rest of the Mac's files from here)."""
    con = db()
    ws = JOBS / f"job-{job_id}"
    shutil.rmtree(ws, ignore_errors=True)
    (ws / "sources").mkdir(parents=True)
    for d in curriculum.sources.chapter_docs(con, doc_id, enabled_only=True):
        rows = con.execute("SELECT n, COALESCE(clean,text) t FROM pages WHERE doc_id=? ORDER BY n", (d["id"],)).fetchall()
        name = re.sub(r"[^\w]+", "-", d["name"].lower()).strip("-")[:60]
        (ws / "sources" / f"{d['kind']}-{d['id']}-{name}.md").write_text(
            f"# {d['name']} ({d['kind']}, doc_id {d['id']})\n\n" + "\n\n".join(f"[[{d['id']}:{r['n']}]] page {r['n']}\n{r['t']}" for r in rows))
    (ws / "SIM_GUIDE.md").write_text(
        "# Interactive visuals in OUTPUT.md\n\nWrite a fenced block whose language is `sim` containing a small self-contained HTML/JS "
        "snippet (body content only). First line lists libraries: `<!-- libs: p5 -->` (also plotly, jsxgraph, three, katex, 3dmol). "
        "p5 is global (`new p5(s => {...})`), Plotly/JXG/katex are globals, three is an ES module (`import * as THREE from 'three'` "
        "inside <script type=\"module\">). No network. Light background, green #2f7d4f. Under ~120 lines. You do not need to test "
        "it: the app renders it in a sandbox and repairs errors automatically.\n")
    (ws / "chapter_map.json").write_text(json.dumps(curriculum.concept_map(doc_id), indent=1))
    (ws / "cts_questions.json").write_text(json.dumps(curriculum.questions_for(doc_id, None, k=400), indent=1))
    diary = con.execute("SELECT text FROM diary WHERE doc_id=?", (doc_id,)).fetchone()
    mist = [dict(r) for r in con.execute("SELECT concept, tag, question FROM mistakes WHERE doc_id=? ORDER BY ts DESC LIMIT 30", (doc_id,))]
    (ws / "student.md").write_text(f"Teacher's notes on the student:\n{diary['text'] if diary else '(none yet)'}\n\nRecent mistakes:\n"
                                   + "\n".join(f"- [{m['tag']}] {m['concept']}: {m['question']}" for m in mist))
    return ws


BRIEF = """You are an expert JEE teacher working as an autonomous agent on this task for one student:

TASK: {task}

Everything you may use is in this folder: sources/ (OCR'd module, CTS/workbook and solutions; cite pages as
[[doc_id:page]]), chapter_map.json, cts_questions.json, student.md (their weak spots: emphasise these).
Rules:
- Work step by step. Read what you need, plan the document, then write it.
- Verify every numeric or symbolic answer with SymPy before writing it: run `{py} -c "..."` (sympy is installed).
- When solving CTS questions, prefer the solutions PDF; if you solve one yourself, say so and verify it.
- Make it genuinely teach: intuition first, key formulas, fully worked examples, traps, quick self-checks.
- You may add interactive visuals as ```sim blocks (see SIM_GUIDE.md; everything you need is in this folder) (self-contained HTML/JS; first line `<!-- libs: plotly -->` etc.
  from p5, three, plotly, jsxgraph, katex).
- Write the FINAL document to OUTPUT.md (Markdown, $LaTeX$ maths, ## headings). The first line must be `# <title>`.
- {learn}
- Stay inside this folder: never list or read paths outside it. Do not browse the web.
"""


def _say(step: dict) -> str | None:
    """Turn an agent tool step into a line a student understands."""
    if step.get("step_type") != "tool":
        return None
    name = step.get("tool_name", "")
    info = step.get("tool_info") or {}
    params = info.get("parameters") if isinstance(info, dict) else {}
    params = params or {}
    path = str(params.get("Path") or params.get("AbsolutePath") or "")
    short = path.split("/")[-1]
    cmd = str(params.get("CommandLine") or "")
    if name in ("read_file", "view_file"):
        return f"Reading {short}" if short else "Reading a source"
    if name in ("write_to_file", "write_file", "replace_file_content", "multi_replace_file_content"):
        return f"Writing {short}" if short else "Writing"
    if name == "run_command":
        if "sympy" in cmd or "python" in cmd:
            return "Checking the maths with SymPy"
        if re.match(r"\s*(ls|cat|head|tail|grep|wc|find|sed -n)\b", cmd):
            return "Reading your material"
        return f"Running {cmd[:40]}"
    if name in ("grep_search", "find_by_name", "list_dir"):
        return "Searching your material"
    return name.replace("_", " ").capitalize()


async def run_agent(ws: Path, prompt: str, on_step, *, model: str = "balanced", minutes: int = 45) -> None:
    """Run `agy` as a real multi-step agent in folder `ws`. It can only WRITE inside `ws` (plus agy's own config/cache
    dirs) and cannot read the app's code or data (the real database included) outside `ws`. `on_step(line)` gets each new step in plain words, for live progress."""
    home = str(Path.home())
    profile = ws / ".sandbox.sb"
    profile.write_text(f"""(version 1)
(allow default)
(deny file-write* (subpath "{home}"))
(allow file-write* (subpath "{ws}") (subpath "{home}/.gemini") (subpath "{home}/Library") (subpath "{home}/.local")
  (subpath "{home}/.cache") (subpath "{home}/.config"))
(deny file-read-data (subpath "{ROOT}/frontend") (subpath "{ROOT}/data") (subpath "{ROOT}/backend/app")
  (subpath "{ROOT}/backend/tests"))
(allow file-read-data (subpath "{ws}"))""")
    prompt = ("This folder holds study material, not a code project: there is nothing to build, install or run "
              "except the commands named below. Work only on the files in this folder. Keep every command short: a "
              "SymPy check should finish in seconds (if one runs long, simplify it).\n\n" + prompt)
    sandbox_exec = Path("/usr/bin/sandbox-exec")  # macOS seatbelt; absent on Linux/CI
    pre = [str(sandbox_exec), "-f", str(profile)] if sandbox_exec.exists() else []
    proc = await asyncio.create_subprocess_exec(
        *pre, llm.AGY, "-p", prompt, "--output-format", "stream-json",
        "--model", llm.MODELS.get(model, model), "--dangerously-skip-permissions", "--sandbox", cwd=ws,
        stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
        limit=1 << 24, start_new_session=True)  # own process group: commands it starts can be killed with it
    assert proc.stdout
    last = None
    try:
        async with asyncio.timeout(minutes * 60):
            async for raw in proc.stdout:
                try:
                    su = (json.loads(raw).get("step_update") or {})
                except json.JSONDecodeError:
                    continue
                if su.get("step_type") == "tool" and su.get("state") == "ACTIVE":
                    line = _say(su)
                    if line and line != last:
                        last = line
                        on_step(line)
    except TimeoutError:
        pass
    finally:
        # kill the agent AND anything it started (a stuck SymPy run would otherwise hold the pipe open forever)
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
        try:
            await asyncio.wait_for(proc.wait(), 10)
        except TimeoutError:
            pass


def _set(con, job_id: int, **kw) -> None:
    sets = ", ".join(f"{k}=?" for k in kw)
    con.execute(f"UPDATE jobs SET {sets} WHERE id=?", (*kw.values(), job_id))
    con.commit()


async def _run(job_id: int) -> None:
    con = db()
    job = con.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
    steps: list[dict] = [{"text": "Gathering your sources", "done": False}]
    _set(con, job_id, status="running", steps=json.dumps(steps))
    ws = _workspace(job_id, job["doc_id"])
    steps[-1]["done"] = True
    _set(con, job_id, steps=json.dumps(steps))
    from . import profile
    prompt = profile.adapt(BRIEF.format(task=job["task"], py=PY, learn=fmt.LEARN_RULE), job["doc_id"])

    def step(line: str) -> None:
        steps[-1]["done"] = True
        steps.append({"text": line, "done": False})
        _set(con, job_id, steps=json.dumps(steps[-40:]))
    await run_agent(ws, prompt, step)
    out = ws / "OUTPUT.md"
    if not out.exists():
        _set(con, job_id, status="failed", error="The agent finished without writing a document.", done_ts=time.time())
        return
    md = out.read_text()
    title = (md.splitlines()[0].lstrip("# ").strip() if md.startswith("#") else job["task"][:60]) or "Notes"
    body = "\n".join(md.splitlines()[1:]) if md.startswith("#") else md
    cur = con.execute("INSERT INTO sheets(doc_id,title,markdown,kind,updated) VALUES(?,?,?,?,?)",
                      (job["doc_id"], title, fmt.clean(body.strip()), "notes", time.time()))
    for s_ in steps:
        s_["done"] = True
    steps.append({"text": "Saved to your documents", "done": True})
    _set(con, job_id, status="done", steps=json.dumps(steps), sheet_id=cur.lastrowid, done_ts=time.time())


def start(doc_id: int, task: str) -> dict:
    con = db()
    cur = con.execute("INSERT INTO jobs(doc_id,task,status,steps,ts) VALUES(?,?,?,?,?)",
                      (doc_id, task, "queued", "[]", time.time()))
    con.commit()
    jid = cur.lastrowid

    def run():
        try:
            asyncio.run(_run(jid))
        except Exception as e:  # never leave a job stuck on "running"
            c = db()
            _set(c, jid, status="failed", error=str(e)[:300], done_ts=time.time())
    threading.Thread(target=run, daemon=True).start()
    return job(jid)


def job(jid: int) -> dict:
    r = db().execute("SELECT * FROM jobs WHERE id=?", (jid,)).fetchone()
    return {**dict(r), "steps": json.loads(r["steps"] or "[]")} if r else {}


def jobs(doc_id: int) -> list[dict]:
    return [{**dict(r), "steps": json.loads(r["steps"] or "[]")} for r in
            db().execute("SELECT * FROM jobs WHERE doc_id=? AND COALESCE(kind,'notes')!='build' "
                         "ORDER BY id DESC LIMIT 20", (doc_id,))]
