# README header draft (surge Dec 14) - generated from real module files only; critic pass required before any README replaces

## What
(critic: write the one-liner from the module map below)

## Why
(critic: one paragraph from the module map below)

## Stack
- languages: py x38, json x10, md x4, js x3, sh x2
- packaging: scripts/standalone

## Module map (first line of each real file)

- `stop.sh` - #!/bin/sh
- `README.md` - # Tutor
- `start.sh` - #!/bin/sh
- `manim/templates.py` - """Reusable Manim Community scenes driven by a tiny JSON spec (env SPEC), so the teacher sends ~100 tokens, no
- `docs/deep-research-report.md` - Conversation with Gemini
- `docs/specs/2026-11-23-oss-integration-design.md` - # Integration design: our thin app + mature open-source parts (option B, approved 2026-11-23)
- `backend/prep.py` - """Overnight preparation: do the expensive work once, so tomorrow's study is instant and cheap.
- `backend/app/pedagogy.py` - """Teaching policy distilled from docs/deep-research-report.md (Gemini Deep Research, 2026-11-23).
- `backend/app/review.py` - """Spaced review of IDEAS, scheduled by FSRS (the algorithm in modern Anki).
- `backend/app/animate.py` - """Manim Community videos from tiny specs: render locally (free), cache forever, reuse everywhere.
- `backend/app/serve.py` - """Run the tutor on demand: macOS (launchd) holds the address and starts this the moment you open the page; af
- `backend/app/fastocr.py` - """Reading PDFs fast, and never stuck.
- `backend/app/__init__.py` - 
- `backend/app/insights.py` - """What the desk shows about you, all from data the app already keeps:
- `backend/app/studio.py` - """Studio (NotebookLM-style): ask for anything, get a ready study artifact built from your sources."""
- `backend/app/dashboard.py` - """Today screen and weak-spots dashboard: everything worth doing today, across all chapters."""
- `backend/app/library.py` - """PDF library: ingest, classify, extract text (with OCR fallback), render pages.
- `backend/app/agent.py` - """Agent mode: big jobs ("full notes with worked examples and every CTS problem solved") run as a real
- `backend/app/tutor.py` - """Lesson generation, grading and mastery tracking. The LLM writes content; this module owns the policy."""
- `backend/app/builders.py` - """Background chapter work done by an AGENT rather than the chat model.
- `backend/app/sources.py` - """Sources: every PDF in a chapter, searchable (SQLite FTS5 over the OCR'd pages), NotebookLM-style."""
- `backend/app/checks.py` - """Checks for what a background agent hands back. Standalone (json + sys only): the same file is copied into t
- `backend/app/verify.py` - """SymPy cross-check for answers. Gemini proposes (expr, expected); we compute and compare, never trusting it 
- `backend/app/ocr_worker.py` - """Quality OCR worker: PaddleOCR-VL (MLX, Apple Silicon) -> Markdown + LaTeX, written into the pages table.
- `backend/app/profile.py` - """What a chapter is FOR, so the same teacher works for any subject.
- `backend/app/main.py` - from __future__ import annotations
- `backend/app/curriculum.py` - """The teacher's knowledge of the chapter: a concept map of the module and a bank of the student's CTS questio
- `backend/app/exam.py` - """Timed exam mode: mixed questions from your CTS banks, JEE marking (+4 / -1 / 0), every miss fed to review."
- `backend/app/teacher.py` - """The teacher: one adaptive conversation per chapter, streamed turn by turn.
- `backend/app/events.py` - """Lightweight in-process SSE pub/sub bus so the UI gets instant push updates without 4s polling."""

## CRITIC VERDICT (fo-inline, 9:10 PM Dec 16)
KEEP existing README, no replacement. Evidence: module map (py x38, tsx x22, backend/app pedagogy/review/animate/exam/library/studio/teacher/verify...) matches the header feature list line by line. Existing header is stronger than any template. Blocking flaws: none.
DECISION: do not replace the README; drafts retire as the staleness check they were.

## 05:00 fire queue note (Dec 25)
Hinglish lexicon DONE: backend/app/hinglish.py (PHRASES+WORDS, hinglishify idempotent, is_hinglish heuristic, lexicon()), wired into daily_audio_revision (lines hinglishified before TTS; mock lines pass through unchanged), 7 tests in test_hinglish.py, full backend pytest exit 0, commit dcf67a1 local. cleanup.py dist-guard added (.backups/cleanup.py.pre-distguard-2026-12-25 backup; first patch attempt broke indentation, restored from backup, re-applied v2, syntax OK). NEXT backlog: demo GIF refresh; frontend polish pass on the photo-quiz chip tint.
