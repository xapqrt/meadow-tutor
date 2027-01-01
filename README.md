# Meadow Tutor

A personal JEE tutor that runs as a web app. You give it a chapter's PDFs (module, CTS sheets, solutions). It plans the chapter, teaches one idea at a time on an interactive study desk, talks with you in English or Hinglish, checks your maths with SymPy, and schedules reviews so you keep what you learned.

![The study desk, a lesson, mistakes, and review](frontend/demo.gif)
[Watch the ~13-second walkthrough: study desk, quiz bank, mistake analyzer, voice chat, 3D topic tree](docs/demo.mp4)
*What a judge sees in the first minute: the guided desk tour, the photo quiz and the explanation ladder lead, with the Today greeting's mock chips (last mock, streak, trend, weakest subject), the confused-topics and boss-battle cards right behind them.*

## Try it in one command

```bash
git clone https://github.com/xapqrt/meadow-tutor.git && cd meadow-tutor && ./demo.sh
```

Smoke check before you open a browser: `curl -s localhost:8000/api/health` answers `ok:true` with SQLite latency once the backend is up.

First run installs the dependencies (about a minute or two); later runs start in seconds.

Then open http://127.0.0.1:8000 (demo.sh picks the next free port if 8000 is taken). Mock study data is included, there is no signup and no API key; every Sarvam feature runs keyless on the built-in mock provider until a real key is set.

Once the desk is up, the mock-test card runs a timed mock built from the deck; the postmortem names your weakest subject and the drill cards chain from it, so the loop is take a mock, read what it flagged, drill that.

![What a fresh visitor sees: the guided desk tour opens on arrival, then the mock-test and formula-drill cards](docs/capture/stranger-tour.gif)
*Fresh-profile capture (no sign-in, no setup) of a new visitor's first minute: the guided tour opens by itself, then the mock-test and formula-drill cards.*

Backend FastAPI, frontend React. On a Mac, the original voice mode (on-device speech, Gemini as teacher through the Antigravity CLI `agy`) still works alongside it.

## See the desk in six shots

Fresh-desk screenshots from the mock study deck (one Optics chapter, zero setup, straight off `./demo.sh`):

| | |
|---|---|
| ![The study desk](docs/screenshots/desk.png)<br>*The desk right after `./demo.sh`: reviews due today, the session planner, and the jump-nav to every card.* | ![Boss battle](docs/screenshots/boss.png)<br>*Boss battle: answer against the clock, combo multiplier, three hearts, and the mistakes it replays after.* |
| ![Mock test](docs/screenshots/mock.png)<br>*Mock test: a 6-question JEE mock built from the deck, one-click sample answers, every attempt logged.* | ![Study streak](docs/screenshots/streak.png)<br>*Study streak: 11 days in a row, an 18-day heatmap, and deck readiness at a glance.* |
| ![Confused topics](docs/screenshots/confused.png)<br>*Confused topics: the two ideas that keep tripping you, with the one-line difference between them.* | ![Deck stats](docs/screenshots/stats.png)<br>*Deck stats: 38 percent exam-ready, the grade mix, and a one-click backup of the whole deck.* |

## Desk tour

The study desk is one scroll of cards. The jump chips up top, keys 1-9, or backtick-card links (a desk deep link opens the mock test straight from a chat message) land you on any card.

| **Photo quiz**<br>![Upload a photo of a problem, the tutor reads it and quizzes you on it](docs/screenshots/desk-photo-quiz.png) | **Study streak**<br>![Daily streak with per-day right-answer bars](docs/screenshots/desk-streak.png) |
| **Confused topics**<br>![Pairs of topics that keep tripping you, with the contrast note](docs/screenshots/desk-confused-topics.png) | **Mock test**<br>![Take a mock, get graded, see your weakest subject](docs/screenshots/desk-mock-test.png) |
| **Teach back**<br>![Explain a topic in your own words and get checked](docs/screenshots/desk-teach-back.png) | **3D topic tree**<br>![Your chapter as a 3D tree, weak spots highlighted](docs/screenshots/desk-topic-tree.png) |
| **Mock history**<br>Every logged attempt on the mock card, under a bold Mock history heading: score, pacing tag (finished in X of Y min), the up-or-down arrow vs the previous attempt, the weakest-first accuracy line, and figure chips that speak their titles to screen readers. | |

## Share a desk card

Every desk card has a stable deep link: append `#card-N` to the app URL and the desk scrolls straight to that card once it renders. Cards are numbered in desk order from 0, matching the jump-nav chips above the desk (click a chip or a link, same target): `#card-0` is the guided tour, `#card-1` the photo quiz, `#card-59` the 3D topic tree. The `1-9` keys land on cards 1-9 the same way, and a shared link works whether or not the chip strip is visible.

## Sarvam edition (Dec 25, 2026)

A second brain for the tutor: the five Sarvam AI products, behind the same features. Shipped state (Dec 29): 78 routes under `/api/sarvam` and 60 Sarvam components wired into the study desk, all keyless on the mock provider.
`backend/app/sarvam.py` is the provider layer (Saaras STT hears you, sarvam-105b thinks,
Bulbul TTS speaks, Document AI/Vision reads photos of notes, Mayura translate bridges
Hinglish). `backend/app/sarvam_features.py` builds every feature on those five verbs:

| Feature | Sarvam products | Keyless state |
|---|---|---|
| Voice revision | Saaras STT + sarvam-105b + Bulbul TTS | runs on the mock now |
| Photo of notes -> quiz | Document AI (sarvam-vision-v1) + sarvam-105b | runs on the mock now |
| Hinglish ELI5 | sarvam-105b + Mayura translate | runs on the mock now |
| Spaced repetition | pure logic | fully working, no key |
| Step-by-step doubt solver | sarvam-105b | runs on the mock now |
| JEE exam mode | pure logic + 105b question banks | fully working, no key |
| Chapter question bank | sarvam-105b question banks | reveal-on-tap MCQ + short answers, runs on the mock |
| Teach-back mode | Saaras STT + sarvam-105b | runs on the mock now |
| Mistake diary | pure logic | fully working, no key |
| Daily 5-min revision audio | Bulbul TTS over the SRS due queue | runs on the mock now |

Creative additions shipped in the same layer: mistake heat map, exam countdown with the
exam-readiness chip on the readiness card, a cram drill that flips overdue cards first
when the exam is inside 7 days, cheat-sheet generator, panic mode, an exam-day screen (countdown and panic plan on one card), marking-scheme
simulator, audio flashcards and the explanation ladder (ELI5 -> ELI15 -> JEE). The mock
loop closes itself end to end: podium rows deep-link straight into a weak-subject drill,
the drill hands you back to a fresh mock once its last card is revealed, drill cards
self-grade with the G / M keys and count consecutive got-its, a Missed grade offers a
one-tap jump to the postmortem answer-diff (or to a fresh mock when no diff is up
yet), the postmortem carries a why-weak ELI5 chip and one-tap result copy (the copy
falls back to naming the missed subjects when no history row matches the result), and the
stats card meters how much of the deck you have graded. The mock
submit asks once when the answers leave blanks: it shows the count first and sends
the blanks on a second click. The browser tab counts the paper down too (MM:SS left) while it is open. The drill answers by
keyboard too: 1 to 4 picks an option on the first unanswered drill question. Scores
and deferred ideas: `docs/sarvam-plan.md`.

The mock answers deterministic fake Sarvam replies, so the whole product runs with zero
keys and zero spend. On teacher turns the mock echoes the student question, so chat reads naturally without a key. The day `SARVAM_API_KEY` appears in the environment (Vivaan's owner
tap), every feature goes live with no code change; the mock never calls the network.

## Mock test loop

One flow, six calls, all keyless on the mock provider:

```bash
curl -s -X POST localhost:8000/api/sarvam/mock-test -H "Content-Type: application/json" -d "{}"   # mixed multi-subject paper
python3 - <<'PY'
import json, urllib.request
B = "http://127.0.0.1:8000/api/sarvam"
p = json.load(urllib.request.urlopen(urllib.request.Request(B + "/mock-test", b"{}", {"Content-Type": "application/json"})))
a = {q["id"]: q["answer_index"] for s in p["sections"] for q in s["questions"] if "answer_index" in q}
r = urllib.request.urlopen(urllib.request.Request(B + "/mock-test/submit", json.dumps({"sections": p["sections"], "answers": a}).encode(), {"Content-Type": "application/json"}))
print(json.load(r)["score"])  # graded + per-subject post-mortem (answers chained from the build response)
PY
curl -s localhost:8000/api/sarvam/mock-test/history                          # score trend, deltas, chronic weakest
curl -s localhost:8000/api/sarvam/mock-test/drill                            # targeted drill at what keeps hurting
python3 - <<'PY'
import json, urllib.request
B = "http://127.0.0.1:8000/api/sarvam"
d = json.load(urllib.request.urlopen(B + "/mock-test/drill"))
a = {q["id"]: q["answer_index"] for q in d["questions"] if "answer_index" in q}
r = urllib.request.urlopen(urllib.request.Request(B + "/mock-test/drill/submit", json.dumps({"subject": d["subject"], "answers": a}).encode(), {"Content-Type": "application/json"}))
print(json.load(r)["score"])  # the drill attempt gets graded and logged as a drill row
PY
curl -s localhost:8000/api/sarvam/mock-test/drill/history                        # the drill lane, kept apart from mock scores
```

Take a mock, get graded, watch the trend, drill the weak spot, and the drill itself gets graded and logged. The drill reads the history and aims at the subject that costs the most marks; mocks and drills stay in separate score lanes.
## Set up in one command

```sh
git clone https://github.com/xapqrt/meadow-tutor.git
cd meadow-tutor
./setup.sh
```

The wizard checks the Mac, installs what is missing, and asks before each large download. Run it again at any time. It skips the steps that are already done.

| Command | What it does |
|---|---|
| `./setup.sh` | Interactive setup. |
| `./setup.sh --yes` | The same, with every question answered by its recommended default. |
| `./setup.sh --check` | Reports what is installed and what is missing. Changes nothing. |

Full output goes to `data/setup.log`.

<details>
<summary><b>What the wizard installs</b></summary>

| Step | Needed? | Download | Notes |
|---|---|---|---|
| Xcode Command Line Tools | Yes on macOS | Apple installer | Builds the on-device OCR tool. |
| [uv](https://docs.astral.sh/uv/) | Yes | ~20 MB | Installs Python 3.12 and every Python package. |
| Node.js 20 or newer | Yes | install it yourself (`brew install node`) | Builds the web app. |
| Antigravity CLI `agy`, signed in | Yes | install it yourself | The wizard checks that Gemini answers. |
| Tutor server (`backend/.venv`) | Yes | ~400 MB | FastAPI, SQLite, SymPy, SciPy, PyMuPDF. |
| Web app (`frontend/dist`) | Yes | ~550 MB of npm packages | React, KaTeX, the Stage and labs. |
| Vision OCR tool (`ocr/vision-ocr`) | Recommended | none | Reads scanned PDFs on the Mac's Neural Engine. |
| Voice mode (`voice/.venv`) | Optional | ~3.5 GB | Kokoro voice and Whisper hearing. Apple Silicon only. |
| Animations (`manim/.venv`) | Optional | ~280 MB + TinyTeX ~350 MB | Short animated explanations. |
| 3:00 AM session builder | Optional, off by default | none | Prepares tomorrow's session with Gemini while the Mac is idle. |
| On-demand start (launchd) | Yes on macOS | none | Starts the tutor when you open the page. |

</details>

<details>
<summary><b>Requirements</b></summary>

- A Mac with Apple Silicon for every feature. An Intel Mac works without voice mode. Linux runs the tutor with `./start.sh` in a terminal, without voice mode, Apple Vision OCR, or launchd.
- 16 GB of memory is comfortable. Voice mode uses about 2.5 GB while it is on.
- About 8 GB of free disk with voice mode, 2 GB without.
- A Google account with a Gemini subscription, signed in to `agy`.

</details>

## First session checklist

- [ ] Open <http://127.0.0.1:8787> and bookmark it. macOS starts the tutor in about 3 seconds.
- [ ] Select **+ New chapter**, pick the module, CTS and solutions PDFs together, and name the chapter.
- [ ] Under **Sources**, select **Read** for any scanned PDF. Gemini reads the page images, so the Mac stays cool.
- [ ] Wait for **Ready · N concepts mapped**. An agent plans the chapter in the background.
- [ ] Select **Talk** on the Stage and say "let's start", or type in the message box.

## How you learn

The **Stage** is the middle of the screen. The teacher puts each idea there: the explanation with real maths, an interactive lab you can drag and break, and an animation when it helps. When it wants to check you, the teacher opens the right tool itself, such as a 45-second X-Ray before a new idea or a Sanity drill after it, and picks the lesson back up when you finish.

Every teaching turn becomes a **slide**. Use the arrows above the lesson to page back through everything it taught you, exactly as it was shown. Select **Back to live** to return.

The chapters sidebar lists the sections of the sheet you have open. Select one and the Reader jumps straight to it. Press **Esc** to close the open sheet or source; focus lands back on the pane tab bar.

<details>
<summary><b>Voice mode: talk to your teacher</b></summary>

Select **Talk** to open the mic. Speak in English or Hinglish. The teacher answers aloud in English, and each word lights up as it is spoken. The text on the Stage appears sentence by sentence, in step with the voice.

- The mic button always shows its state: **Listening**, **Speaking** with a live level meter, **Mic open** while the teacher talks, **Thinking**, or **Mic off**.
- Press **M** or select the mic button to mute. While muted, you can still type.
- Talk over the teacher to interrupt it. Its own voice from your speakers does not count as you.
- Hold **Space** to talk only while the key is down.
- The line under the mic shows what was heard. If nothing came through, it says so.
- Change the voice and speed with the settings button. The default voice is Kokoro's **Heart**.

The first answer of a session takes about 7 seconds while the voice models load. After that, the teacher starts speaking about 6 seconds after you stop. Most of that time is Gemini writing its first words.

</details>

<details>
<summary><b>Keyboard shortcuts</b></summary>

| Key | Action |
|---|---|
| **Space** (hold) | Talk while held |
| **M** | Mute or unmute the mic in voice mode |
| **←** / **→** | Previous or next slide |
| **⌘J** | Jump to any lab |
| **⌘1** to **⌘0** | Open a lab directly |
| **⌘K** | Search every chat, start a chapter, or give the agent a job |
| **Esc** | Close the open sheet or source |
| **G** / **M** | On the drill card: once the answer is showing, mark it **G**ot it or **M**issed |
| **?** | Show all shortcuts |

On the study desk the same keys run the day: **r** starts the review of whatever is due, **n** opens a new note, **e** takes a mock exam, and **1-9** jumps straight to card 1-9. The desk shows these as tappable pills too, so they work the same on a touch screen.

Shortcuts never fire while you type in a box.

</details>

<details>
<summary><b>The labs</b></summary>

All labs use the current chapter's own content. Sanity and Ghost are written from the module by Gemini once per chapter and saved. Radar and Triage use the chapter's question bank, which is built from the CTS sheets, or from the workbook and the module's illustrations when a chapter has no CTS sheet.

| Lab | What you practise |
|---|---|
| 45-second X-Ray | What you already know, so the teacher skips it |
| 10-second Radar | Spotting the first move in a problem |
| 5-second Sanity | Killing wrong options with units and limiting cases |
| Ghost Derivation | Filling in the key step of a derivation, with fewer hints each time |
| 15-second Triage | Deciding solve, skip, or later under +4/−1 marking |
| Wrong-Equation | Comparing your formula against reality on a graph |
| Formula DAG | Compressing a chapter to its first principles |
| Chem Studio | Mechanism flips and inorganic exceptions |
| Autopsy | Your mistakes by type, and a pre-exam checklist |

</details>

<details>
<summary><b>Everything else</b></summary>

- **Desk** (home): what to study next, reviews due, your idea garden (ideas wilt as you forget them), how sure you are versus how right, and a session planner.
- **Review**: one fresh question per idea that is due, spaced with FSRS. Every idea you are taught gets a review card.
- **Studio**: a study guide, formula sheet, mind map, flashcards, or quiz for the chapter.
- **Documents**: open in a reader with contents, find, practice mode, and a **Stuck? Learn** link under every problem that jumps to the theory it needs.
- **Agent mode**: give it a big job, such as "full notes with worked examples and every CTS question solved". It works for minutes and saves a document.
- **Σ** types maths. The camera button sends a photo of your working.

</details>

## How it works

```mermaid
flowchart LR
	you([You]) -->|speech| mic[Mic + VAD in the browser]
	mic -->|16 kHz audio| stt[Whisper on MLX<br/>chapter terms + Hinglish lexicon]
	stt -->|what you said + hesitation| teach[Teacher turn<br/>backend/app/teacher.py]
	you -->|typing| teach
	teach <-->|prompt / streamed reply| gem[(Gemini via agy)]
	teach -->|sentences| tts[Kokoro TTS on MLX<br/>real word timings]
	tts -->|audio + timings| stage[Stage: text, labs, slides<br/>in step with the voice]
	teach -->|maths| sympy[SymPy checks]
	teach --> db[(SQLite: chapters, progress, reviews)]
```

<details>
<summary><b>How a new chapter gets ready</b></summary>

1. The server reads each PDF's text layer. Scanned pages wait for you to select **Read**.
2. Apple Vision reads scanned pages on the Mac in seconds. Gemini then reads the page images and writes the maths as LaTeX.
3. Gemini builds the question bank from the CTS sheets, or from the workbook and the module when there is no CTS sheet.
4. An agent reads the whole module, the questions, and the solutions. It writes the concept map, the ideas in each concept, and which ideas every question needs.
5. The teacher may show a question only after it has taught every idea that the question needs. The server enforces the rule.

</details>

<details>
<summary><b>What leaves your Mac</b></summary>

Only Gemini requests leave the Mac. They carry the prompt for each teaching turn: chapter text, your recent messages, and your progress notes. Page images go to Gemini only for PDFs you chose to read. Your voice never leaves the Mac. Speech-to-text and text-to-speech run locally. Your database, PDFs, and recordings stay in `data/`, which git ignores.

</details>

<details>
<summary><b>Configuration</b></summary>

| Variable | Default | Effect |
|---|---|---|
| `JEE_DB` | `data/tutor.db` | Database path. Tests and evals point this at a copy. |
| `TUTOR_IDLE_MIN` | `15` | Minutes of quiet before the server stops itself. |
| `JEE_OVERNIGHT` | `0` | `JEE_OVERNIGHT=1 ./start.sh` also installs the 3:00 AM session builder. |
| `JEE_VOICE_IDLE_S` | `300` | Seconds without a voice session before the voice process exits. |
| `JEE_VOICE_PORT` | `8796` | Port of the local voice process. |
| `JEE_STT_LANG` | `hi` | Whisper language hint. `hi` handles Hinglish and English. `auto` lets Whisper detect it, which is slower. |
| `JEE_STT_MODEL` / `JEE_TTS_MODEL` | Whisper large-v3-turbo / Kokoro-82M | Swap the voice models. |
| `JEE_VOICE_BACKCHANNELS` | off | `1` plays a short "mm-hm" while Gemini thinks. |

</details>

<details>
<summary><b>Troubleshooting</b></summary>

- **The page does not load.** Run `./setup.sh --check`. If the tutor is installed but idle, open the page again and wait 3 seconds. The log is `data/backend.log`.
- **The teacher never answers.** Gemini is not reachable. Run `agy` in a terminal and sign in again.
- **Voice mode says "Voice isn't set up".** Run `./setup.sh` and answer yes to voice mode, or run `./voice/setup.sh`.
- **The mic shows Listening but nothing is heard.** Check that the browser has microphone permission for `127.0.0.1`, then select **End** and **Talk** again.
- **The teacher keeps stopping.** Use headphones, or lower the speaker volume. Interruptions need half a second of real speech, but very loud speakers can still leak into the mic.
- **The Mac gets warm.** Look under **Sources** for a PDF that is still being read, and select **Stop**. Voice mode uses the GPU briefly for each sentence. The voice process exits 5 minutes after you leave voice mode.
- **Stop everything now.** `./stop.sh` stops the tutor until you open the page again. `./stop.sh --off` also stops it from starting on its own.

</details>

## Develop

```sh
cd backend && .venv/bin/python -m pytest -q          # 160 tests, Gemini and agents faked, on a copy of the database
cd voice && .venv/bin/python -m pytest -q tests      # 18 tests: speech gating, hallucination filters, lexicon
cd frontend && npm test                              # 117 tests: formatting, voice sync, mic state, slides
cd frontend && npm run build                         # the server serves frontend/dist
```

- On a fresh clone, the backend tests seed a synthetic database. They never touch `data/tutor.db`.
- For live editing, run `npx vite` in `frontend/` and open port 5173.
- To test against a copy of your data, start a second server: `JEE_DB=/tmp/copy.db .venv/bin/python -m uvicorn app.main:app --port 8795`. The keyless Sarvam stores (mistake diary, SRS cards, exam logs) follow the copy too, so a fresh copy starts clean.
- Voice accuracy: `voice/.venv/bin/python voice/eval/run_eval.py` (speech) and `voice/eval/hallucination_eval.py` (silence and noise). Record your own voice with `run_eval.py --record`.

<details>
<summary><b>Project layout</b></summary>

| Path | What it holds |
|---|---|
| `backend/app/teacher.py` | Teacher turns, the prompt, grading, mastery |
| `backend/app/voicelive.py` | The live voice WebSocket (`docs/voice-live-protocol.md`) |
| `backend/app/curriculum.py`, `ledger.py`, `builders.py` | Chapter map, question bank, teaching ledger, agent jobs |
| `backend/app/accuracy.py`, `radar.py`, `xray.py`, `neuro.py` | The labs |
| `backend/app/cloudocr.py`, `fastocr.py` | Reading PDFs (Gemini and Apple Vision) |
| `backend/app/llm.py` | Gemini through `agy`, with a session opened ahead of time |
| `voice/server.py` | Local speech-to-text and text-to-speech |
| `voice/lexicon/` | Hinglish and English word lists and the JEE glossary |
| `frontend/src/StageMode.tsx` | The Stage, labs, slides, and voice mode |
| `frontend/src/useVoiceLive.ts` | Mic capture, playback, barge-in, and text sync |
| `setup.sh`, `start.sh`, `stop.sh` | Setup wizard, on-demand start, stop |

</details>

### Accessibility invariants (tested)

`frontend/tests/arialabels.test.ts` enforces three rules across every Sarvam card:

- Every `input`, `textarea` and `select` carries `aria-label`, `aria-labelledby`, or a wrapping `<label>`.
- Every `<button>` has a programmatic name: an open-tag `aria-label`/`aria-labelledby`/`title`, visible text, a JSX string literal, or a variable render expression. Icon-only buttons need an explicit `aria-label`.
- Any component that sets a busy state and awaits a fetch must render its status line with `aria-live="polite"`.

A fourth guard, `frontend/src/rowchiparia.test.ts`, keeps the mock-history figure chips' aria-labels non-empty, so every number in the history rows announces what it measures.

Status lines use one pattern: async busy and error text renders inside an `aria-live="polite"` element (`.recall-err` for errors), so screen readers announce state changes without a full re-render. Errors clear on the next successful action. Add new cards by copying one that already passes; the guard test fails the build on an unnamed button, an unlabeled control, or a missing live region.

## Keyboard shortcuts

On the Today desk: `r` starts a review when something is due, `n` opens the new-chapter upload, and `e` starts a timed test when a question bank has content. On the drill card, `G` marks the card Got it and `M` marks it Missed once the answer is showing, so a full drill runs from the keyboard. On the mock and the drill, `1` to `4` pick an option on the first unanswered multiple-choice question. The mock card carries a See-all-shortcuts chip that jumps straight to the cheat sheet. The shortcuts stay quiet while you type in an input or hold a modifier. Keyboard focus is visible on buttons, chapter cards and sidebar entries (focus-visible outlines).

A fresh account gets pointed, not blank stares: the due line, shelf and chapters sidebar each say what to do next until there is content.

## Credits and licences

The code is under the [MIT licence](LICENSE). The voice models and word lists keep their own licences:

- [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0) and [Whisper large-v3-turbo](https://github.com/openai/whisper) (MIT), run with [mlx-audio](https://github.com/Blaizzy/mlx-audio).
- `voice/lexicon/hinglish_*.tsv` derive from Google's [Dakshina dataset](https://github.com/google-research-datasets/dakshina) (CC BY-SA 4.0) and stay under that licence.
- `voice/lexicon/en_freq.tsv` derives from [wordfreq](https://github.com/rspeer/wordfreq) data (CC BY-SA 4.0).

## Manual setup (no demo script)

```bash
git clone https://github.com/xapqrt/meadow-tutor
cd meadow-tutor/backend
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
python3 -m uvicorn app.main:app --port 8000
```

On a Mac, `./setup.sh --yes && ./start.sh` does the same plus the launchd app.
