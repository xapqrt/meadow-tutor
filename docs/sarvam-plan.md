# Sarvam plan for Meadow Tutor (Dec 25, 2026 mandate)

Vivaan's mandate: turn Meadow Tutor into a Sarvam-powered studying tutor, a Hinglish
voice friend, keep improving it every cycle, commit daily. KAAM-KARO stays; this runs
alongside it. Five Sarvam products carry the features.

## Feature -> product map (the mandate's five)

| Feature | Sarvam products | Where it lives |
|---|---|---|
| Voice revision | Saaras STT (saaras:v4) + sarvam-105b + Bulbul TTS (bulbul:v4-flash) | sarvam_features.voice_revision |
| Photo of notes -> quiz | Document AI/Vision (sarvam-vision-v1) + sarvam-105b | sarvam_features.notes_to_quiz |
| Hinglish ELI5 | sarvam-105b + Mayura (mayura:v1) | sarvam_features.eli5 |
| Spaced repetition | pure logic | sarvam_features.SRS |
| Step-by-step doubts | sarvam-105b | sarvam_features.doubt_solver |
| JEE exam mode | pure logic runner + 105b banks | sarvam_features.run_exam / generate_question_bank |
| Teach-back | Saaras STT + sarvam-105b grading | sarvam_features.teach_back |
| Mistake diary | pure logic (105b narrative optional) | sarvam_features.MistakeDiary |
| Daily 5-min audio | Bulbul TTS over the SRS due queue | sarvam_features.daily_audio_revision |

The tutor already had FSRS review, an exam module, OCR pipelines and a live voice loop
from the Gemini era; the Sarvam layer adds the product-backed paths without touching
that code (nothing deleted).

## Creative brainstorm, harsh-scored (wow / keyless-feasible / Sarvam-use / demo / effort, /10)

| Idea | Score | Verdict |
|---|---|---|
| Mistake heat map (diary + overdue SRS -> topic risk) | 7 / 10 / 6 / 8 / 2 | BUILT |
| Panic mode (night-before: worst topics first, 10-min audio) | 8 / 9 / 7 / 9 / 3 | BUILT |
| Explanation ladder (ELI5 -> ELI15 -> JEE) | 7 / 8 / 8 / 8 / 2 | BUILT |
| Marking-scheme simulator (examiner's-eye grading) | 8 / 8 / 8 / 8 / 3 | BUILT |
| Exam countdown streaks | 6 / 10 / 4 / 6 / 1 | BUILT |
| Cheat-sheet generator from notes | 6 / 8 / 7 / 7 / 2 | BUILT |
| Audio flashcards for the commute | 6 / 8 / 7 / 7 / 2 | BUILT |
| Phone-call tutor (Sarvam voice agent calls you) | 9 / 2 / 9 / 9 / 8 | DEFERRED: needs key + outbound voice rail |
| WhatsApp daily digest | 6 / 1 / 5 / 5 / 6 | DEFERRED: external channel, per-item yes |
| Peer battle mode | 7 / 3 / 4 / 7 / 7 | DEFERRED: needs two users |
| Brain dump (free recall check) | 8 / 9 / 6 / 8 / 3 | BUILT (Dec 25 09:30 fire) |
| Formula drill (fill-in-the-blank recall of exam formulas) | 7 / 9 / 6 / 8 / 2 | BUILT (Dec 25 09:40 fire) |
| Misconception buster (fact-check your own claim, fix + retest) | 8 / 9 / 6 / 9 / 2 | BUILT (Dec 25 10:10 fire) |
| Speed round (60s rapid-fire drill on one chapter) | 7 / 9 / 5 / 9 / 2 | BUILT (Dec 25 10:50 fire) |
| Handwriting neatness scorer | 5 / 4 / 6 / 6 / 6 | DEFERRED: thin wow for effort |

Built set = everything keyless-feasible now; deferred list carries the reason.

## Shipped state (Dec 26, 2026 sweep)

All keyless, suite green on pushed head (68b68d3). Counts now: 29 @router routes / 25 sarvamCards.

- Question-bank card (notes_to_quiz frontend): e5f5c6a, reveal-on-tap MCQ + short answer, junk-tolerant adapter, 3 tests (Dec 26).
- Mock echo fix: 680e3f7, teacher-turn prompts echo the student question, suite 7/7 (Dec 26).
- Landscape demo v2: 2c0c375, 26.8s full cut, echo-fixed chat beat, 5 beats + end card (Dec 26).
- Mobile polish: 68b68d3, 44px tap targets, compact session chip under 420px, t3d reset pill contained (Dec 26).
- 3D topic tree: recentered embed 23e00e8 (Dec 26), topic-tree beat in the demo GIF 2e1bf1c, touch audit queued.
- Grade card (board-style marks with coverage, gaps, examiner note): ab43d06 (Dec 25); exam mode card 4850832, teach-back card fcddb75.
- Video lesson planner: live on the desk (frontend/src/SarvamVideoLesson.tsx).

Demo v2.1 candidate (adds a mobile beat + t3d pass) is built drafts-only; swapping demo.mp4/README stays a Vivaan per-item yes.

## Key gate (named every report until done)

Owner tap, Vivaan only: log in to indus.sarvam.ai once (the Sarvam credit email asks
for exactly this so the 1,000 hackathon credits land), then save SARVAM_API_KEY in the
vault. Meadow Tutor swaps mock -> live on that variable alone; no code change, no spend
beyond what he authorizes (free credits first: 100 signup + 1,000 hackathon).

## RSI loop for this project

Pre-registered prediction MT-1 (00:36 IST Dec 25): repo carries the Sarvam provider
layer + feature layer + 44 green tests + README product map + this plan doc, all pushed
to main, before 02:13 IST. Scored at the 02:13 Muse check-in, element by element.

## Daily-commit loop

A daily build-and-commit driver fires once a day (21:00 IST): pick the next improvement
from this doc's backlog, build it keyless, keep the suite green, commit with a real
message, push. Backlog after Dec 26: Hinglish
lexicon hooking into voice/, mock-to-live swap once SARVAM_API_KEY lands in the vault, demo v2.1 swap pending the per-item yes.

Dec 28 0520 IST: mock-test loop shipped end to end (build -> submit -> history -> drill, /api/sarvam/mock-test*), README documents the loop, suite green on pushed head.
Dec 28 0900 IST: drill loop closed - POST /api/sarvam/mock-test/drill/submit grades and logs drill rows, GET /api/sarvam/mock-test/drill/history reads them, mock history stays mock-only (cce31b4); blank written answers score 0 by rule (abcfb11); README loop refreshed to six calls, cold-verified.

Dec 28 0749 IST: cold-clone stranger test on 6cb3f1d found the README build line broken as written (GET on a POST route 404s) and the submit line needs an answers.json a stranger does not have; README fixed to POST + chained python submit, suite green on pushed head.

Dec 29: mock-loop UX run, five cards plus docs - deck progress meter on the stats card (graded X of N), a drill loop closer that deep-links back to the mock once the drill's last card is revealed, one-tap copy of the result summary, a Why am I weak here? chip on the postmortem that fetches the ELI5 ladder for the weakest subject, drill self-grading with the G / M keyboard keys and a consecutive got-it streak, and a drill Missed jump to the answer diff. Every card pure-logic with vitest; README gained the keyboard-shortcut rows and a 60-component shipped-state line (head a1d9c2d). Verification: full vitest sweep 408 tests / 107 files green on 917daab, pytest 434 green, and a cold-clone stranger test PASSED on fresh main f18ae0b - demo.sh ran clean on 127.0.0.1:8000 and the keyless loop (build 3 sections / 6 questions -> submit graded 12/24 weakest physics -> drill 4/8 -> both histories logged) worked end to end with zero setup.
