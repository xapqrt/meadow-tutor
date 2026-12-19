# Tutor

![demo](frontend/demo.gif)

A personal JEE tutor that runs on this Mac. Gemini comes through your Google subscription via the Antigravity CLI (`agy`); no API key.

**Just open http://127.0.0.1:8787** (bookmark it). macOS starts the tutor the moment you open the page (~3 s the
first time) and it shuts itself down, Gemini sessions included, after 15 idle minutes with nothing in progress, so
it uses nothing while you are not studying. `./start.sh` is the one-time setup (already done on this Mac);
`./stop.sh` stops it now, `./stop.sh --off` stops it starting on its own.
After changing frontend code, run `cd frontend && npm run build` (the server serves the built site); for live
editing, `npx vite` still works on :5173.
- **Desk**: a weekly note from your teacher, a session planner ("I have 40 min"), your **idea garden** (seed = not
  taught, sprout = taught, flower = you used it; plants wilt as FSRS says you are forgetting), how sure vs how right
  you are (and whether guessing pays under +4/-1 marking), and habits to fix, found across all your mistakes.
- **In a lesson**: the idea you are learning is pinned on top; under every reply: simpler / deeper / another
  example / make a review card / save to My notes; select any words for a quick "Explain this"; when the teacher
  asks something you can say how sure you are. Cmd+K searches every chat.
- UI text lives in `frontend/src/copy.ts`; each chapter's notation and answer style is written by the agent when it
  plans the chapter (`backend/app/style.py`), so prompts no longer carry one chapter's examples.
- **Review** (Today → Review now): one fresh question per due idea, mixed across chapters, FSRS spacing, answer
  keys checked with SymPy. Every idea you are taught gets a card automatically.

## Daily use
- **Today** (home): what to study next per chapter, reviews due, weak spots with one-tap fixes, weekly progress, daily goal, timed test.
- **A chapter**: Sources on the left (tick what the teacher may use), the conversation in the middle, Notebook / Studio on the right.
- **Teach mode**: just talk. The teacher plans from the chapter map, uses your module + CTS + solutions, shows live visuals and Manim animations, and checks maths with SymPy.
- **Agent mode** (switch in the message box, or `+ New` / Cmd+K): give it a big job ("full notes with worked examples and CTS solved"). It works for minutes and saves a document.
- **Studio**: study guide, formula sheet, mind map, flashcards, quiz, or "make anything".
- **Σ** types maths, **camera** sends a photo of your working.

## What runs where
- `backend/app/teacher.py` teacher turns (streamed), `curriculum.py` chapter map / CTS bank / mastery gate, `agent.py` agent jobs (write-sandboxed),
  `animate.py` + `manim/templates.py` Manim videos (cached in `data/anim`), `exam.py` timed tests, `llm.py` warm Gemini session.
- OCR (only after you say yes, per PDF): Apple Vision reads scanned pages on-device in seconds, then Gemini reads the page images and writes the maths as LaTeX. Nothing heavy runs on the Mac.
- Quality check: `cd backend && .venv/bin/python -m evals.run_eval --doc 3 --turns 4` (runs on a copy of the database).

## Tests

Everything runs on a throwaway copy of your database; your real data is never touched.

```sh
cd backend && .venv/bin/python -m pytest tests -q -p no:warnings   # 84 tests, ~4 s, Gemini and agents faked
cd frontend && npm test                                            # text formatting (highlights, maths, reveal)
```

The backend suite covers the teaching ledger (taught-before-tested gate, a brand-new chapter's full build, map
rebuilds keeping progress, history backfill), agent jobs (their checks, saving, and the chat fallback when an agent fails), whole teacher turns through the real code path, and every HTTP
endpoint. For a browser run against an isolated copy, start a second backend with `JEE_DB=<copy>` on another port
and point a second Vite at it with `TUTOR_API=http://127.0.0.1:<port> npx vite --port 5183`.

## How a new chapter gets ready (automatic)

Upload the PDFs → pages are read (text layer, else on-Mac OCR) → CTS question bank → **chapter plan by an agent**:
it reads the whole module, the questions and the solutions, and writes the concept map, the ideas in each concept
(the **teaching ledger**) and which ideas every question needs → the chat model checks the past conversation for
what was already taught. The teacher can only show a CTS question once every idea it needs is taught; the server
enforces it. As more pages are read, the plan is redone and your progress is kept (matched by name).

## Agent vs chat: who does what

| Chat model (warm session, streams, seconds) | Agent (`agy` with tools, background, minutes) |
|---|---|
| Teaching turns, grading, hints | Chapter plan: concept map + ideas + what each question needs |
| Extracting questions page by page | Tagging a new CTS sheet against the ideas (reads the solutions) |
| Reading the chat once for what was taught | Answer keys from the solutions PDF, checked with SymPy |
| Fixing a broken visual, Studio items, exams | Big notes jobs you give it (Agent button) |

Rule of thumb: if a job needs reading a whole book, cross-checking or verifying its own work, an agent does it;
if you are waiting for it live, the chat model does it. Every agent job runs in a folder it alone can write to,
runs `check.py` on its own output until it passes, and the server re-runs the same checks before saving. If an
agent fails, the older chat pipeline does that job instead, so a chapter never gets stuck. The Notebook shows what
the agent is doing live. Code: `backend/app/builders.py`, checks in `backend/app/checks.py`.

## Working on this repo (fresh clone)

Not in the repo (kept local on purpose): `data/` (the SQLite database with chats, progress and the imported PDFs),
all PDFs, the Python virtualenvs, `node_modules`, the built `frontend/dist`, rendered videos and the OCR model.
- Backend: `cd backend && uv venv && uv pip install -r requirements.txt` (or the deps in `pyproject.toml`), needs the
  Antigravity CLI `agy` logged in for Gemini. Frontend: `cd frontend && npm install && npm run build`.
- Manim (`manim/.venv`) needs TinyTeX; OCR needs only the Vision tool in `ocr/` (built on first use).
- The backend tests copy `data/tutor.db` and expect a chapter with id 3 (see `backend/tests/conftest.py`); on a fresh clone the conftest seeds a synthetic database (two chapters, ideas, a question
  bank, answer keys and a cached animation), so the suite runs with no developer data. Frontend tests: `npm test`.
