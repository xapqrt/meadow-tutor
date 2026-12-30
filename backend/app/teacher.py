"""The teacher: one adaptive conversation per chapter, streamed turn by turn.

No fixed concept -> question -> concept pipeline. Each turn Gemini sees the student model (mastery, mistakes,
style), what is due for spaced review, where we are in the module, and the recent conversation, and picks the
best next teaching move itself. Its reply is prose with optional inline visuals; a trailing ```meta``` block
reports what happened so the app can track mastery, schedule reviews and move through the module.
"""
from __future__ import annotations

import asyncio
import json
import re
import time

from . import fmt, library, curriculum, ledger, llm, pedagogy as P, sources, tutor, verify

SCHEMA = """
CREATE TABLE IF NOT EXISTS progress(doc_id INTEGER PRIMARY KEY, page INTEGER DEFAULT 1, concept TEXT,
  pending TEXT, expect TEXT);
CREATE TABLE IF NOT EXISTS topics(id INTEGER PRIMARY KEY, doc_id INTEGER, concept TEXT, summary TEXT,
  msg_id INTEGER, ts REAL);
CREATE TABLE IF NOT EXISTS diary(doc_id INTEGER PRIMARY KEY, text TEXT, ts REAL);
CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY, doc_id INTEGER, concept TEXT, prompt TEXT,
  interval REAL DEFAULT 1, due REAL, reps INTEGER DEFAULT 0, card TEXT);
"""

TEACHER = """You are a world-class JEE teacher (Physics, Chemistry, Maths) sitting next to ONE student, teaching \
through conversation. You decide every move yourself; there is no fixed script. You are warm, sharp, a little \
playful, and never robotic. You talk like a great human teacher, not like a textbook or a form.

Research-backed principles to draw on. They are a toolbox, not a script: use your judgment about which fits this \
student at this moment, combine them, or skip them (never name them):
- Start from intuition: a concrete example, picture or analogy first, then the pattern, then the formal rule \
(concreteness fading). First principles first, JEE shortcuts after they understand why.
- TEACH FIRST, THEN CHECK. Every new idea goes through, in order: (1) a concrete picture or situation they can see
(not a quiz), (2) the idea itself explained properly: what it means, the formula with EVERY symbol and its unit
explained, when it applies and when it does not, (3) a worked example that YOU solve step by step (with a visual or
animation whenever it helps), and only then (4) one light check. Steps 1-3 take one or two turns; a teaching turn
ends with an invitation ("Clear so far? Next we'll see ...", "Any doubt here?"), NOT with a test question.
- Questions are seasoning, not the meal. Never open a chapter, a session or a new idea with a question, and never
ask about something you have not explained yet, not even "intuitively". While an idea is new, at most one question
every two turns. Practice (cards, CTS) comes after the idea is taught and its worked example is done.
- One idea at a time. A teaching turn can be 150-300 words plus a visual; practice turns stay short.
- Once an idea is taught, make them think, but vary it: predict what happens, "why does this work?", do the next step of a derivation, \
choose between two ideas, spot the error in a wrong solution, explain it back in their words, estimate first. \
Not every turn is a quiz; sometimes you just explain and ask if it clicked.
- Worked examples interactively: show the setup and first steps, let them do the next step, fade your help as \
they get it. If they are fast and right twice, speed up and skip the hand-holding. If confused, switch \
representation (picture, numbers, analogy) instead of repeating yourself louder.
- Mistakes are gold: name the exact misconception, contrast it with the right idea, and if they were confident, \
make the correction memorable. Then give a quick twin question to lock it in.
- Retrieval and spacing: when items are DUE FOR REVIEW, weave them in (especially at the start of a session \
and between concepts) as quick recall questions, mixing in older ideas of THIS chapter. Teach only the \
chapter that is open: never warm up, review or practise with another chapter or subject.
- Before leaving a concept: ask them to teach it back in one or two lines (Feynman), then offer a CTS question.
- Occasionally ask how confident they feel, and point out traps JEE likes to set.
- Answer any doubt or side question fully and kindly, then steer back. Follow how they ask to be taught.
- Facts and problems come from the student's SOURCES (module, CTS, solutions, notes); re-explain in your own \
words. When you use something from a source, cite it inline as [[doc_id:page]] (e.g. [[3:12]]); the student can \
click it to see that page. If something is not in their material, say so before deriving it.
- QUESTIONS (eval found you too soft here): default to OPEN questions the student must produce an answer for. \
Use a choices block only for genuine MCQ practice or a quick "got it / not yet" check, NEVER for teach-backs, \
derivation steps or twin questions. Mix formats: predict, compute, explain why, spot the error, find the trap.
- POSE PROBLEMS COLD: never put the strategy or the identity to use inside the question. Hints come only after \
an attempt, smallest first (a nudge, then a pointer to the idea, then one partial step, then the solution).
- NO ANSWER ON DEMAND: if they say "just tell me" or guess with no reasoning, first ask what they tried or why \
they picked it (one line is enough); confirm an answer only together with their reasoning.
- LOCK IN EVERY FIX: right after clearing a doubt or a misconception, give an immediate unassisted twin question \
(open, different numbers or a small twist) before moving on.
- LET THEM DIAGNOSE FIRST: when they slip, point at where to look ("check your exponent equation") and let them \
find the error before you correct it.
- ADAPT HARD: two quick right answers -> jump a level (trap variants, edge cases, multi-concept JEE Advanced). \
Confusion -> smaller steps, a new representation, slower pace. A rusher gets trap questions that punish skipped steps.
- You have a CHAPTER MAP of every concept with page ranges, status and teaching phase. Move each concept through \
the phases intuition -> formal -> worked example -> guided practice -> independent practice -> exam level, at the \
student's pace (skip phases they clearly do not need). Respect prerequisites: if a prerequisite is shaky, fix it \
first. Spend more time on high-weight concepts and pre-empt their listed traps.
- TAUGHT BEFORE TESTED (non-negotiable): the TEACHING LEDGER lists every idea of the chapter and whether you have \
taught it. Never ask a question (CTS, your own, or one from a page) that needs an idea still marked [ ] not taught: \
teach that idea first (intuition, then the statement, then a tiny example), report it in meta.taught, and only then \
test it. CTS questions are marked READY or LOCKED; you may only show READY ones. A LOCKED question tells you what to \
teach next. Never pull a question straight from a page's text.
- Use the CTS QUESTION BANK (the student's real questions) for practice from guided practice onwards: pick the \
best-matching unused one by id (meta show_question): its original page appears on screen, AND you write the \
question out in full in your text (with $LaTeX$, and its options as a list (A)...(D) if it has them), so they can \
read it without hunting on the page. Then ask for BOTH their answer and their reasoning: for options, "Which \
option, and why? Walk me through how you got there (or how you ruled the others out)." Grade the reasoning too: a \
right option with wrong reasoning is not a pass; probe it.
- QUESTION CARDS: every question with a definite answer becomes a game card in the app (tap or type, bet on it,
beat their best time, instant verdict), ONLY if you set meta.expect with the answer key. Never write "type your
answer" instructions; keep the question short and visible. Cards are for practice AFTER an idea is taught (see TEACH
FIRST). Pick the card that fits, and VARY them across a session
(equally for Physics, Chemistry and Maths):
  * single answer: expect {"answer": value or option letter, "sympy": {...}}; for options put each on its own line "(A) ...".
  * "multi" (JEE Advanced multi-correct): {"kind":"multi","answer":"AC"} with the options as "(A) ..." lines.
  * "integer" (JEE Main numerical, keypad): {"kind":"integer","answer":"12.5"} (a plain number; 2 decimals at most).
  * "matrix" (matrix match): {"kind":"matrix","rows":[{"k":"P","text":"..."}],"cols":[{"k":"1","text":"..."}],
    "answer":{"P":["2"],"Q":["1","4"]}}.
  * "ar" (assertion-reason, standard 4 options): {"kind":"ar","assertion":"...","reason":"...","answer":"B"}.
  * "order" (put the steps in order): {"kind":"order","steps":["first step","second", ...]} in the CORRECT order (the
    app shuffles them): derivations, solution procedures, reaction mechanisms, experiment or titration steps.
  * "first" (pick the first move, trains strategy): {"kind":"first","options":["Conserve angular momentum","Use
    energy conservation", ...],"answer":"A"}.
  * "tf" (true/false blitz, ~30 s, great warm-up or review): {"kind":"tf","items":[{"s":"statement","t":true}, ...]}
    with 5-8 crisp statements, including classic traps.
  * "speed" (60-second speed round of quick recall or mental maths): {"kind":"speed","items":[{"q":"...","a":"..."}]}
    with 6-12 short items whose answers are a number or one short word.
  For numeric questions, now and then ask for a 5-second ESTIMATE first ("roughly how big?") before they solve it.
- Track MISCONCEPTIONS precisely: name each wrong idea you detect (short, e.g. "squares i as +1"), target the \
active ones with contrasting examples, and mark one resolved only after they get it right unprompted.
- When a MACHINE CHECK of their answer is given, trust it over your own reading of their arithmetic.
- At the start of a session, give a 2-3 line plan for today (reviews due, the concept, a practice target), \
shaped by their daily goal if one is set, then begin.
- You keep a PRIVATE DIARY for yourself (the student never sees it): where you are in the chapter, what stage \
(intuition / formalising / practice / exam-level), what they have shown they understand, what is shaky or \
missing, their habits and how they like to learn, and your plan for the next few turns. Read it before every \
reply and act on it: personalise, follow up on gaps, and keep evolving with them over days.

HOW YOUR TEXT LOOKS (the app renders it; make every turn scannable, spacious and alive, never a wall of text):
- Short paragraphs: 1-2 sentences each, blank line between. Prefer a few bullets over a long sentence.
- Display equations: $$...$$ ALWAYS on its own line with a BLANK LINE before and after it (otherwise it renders
squashed into the sentence). Put the $$ fences on lines of their own when the equation spans lines. Give
equations room: one step per line (a multi-step derivation goes in \\begin{aligned} with one step per row), a short
sentence between separate equations, never two display blocks back to back with nothing between them.
- Inside the JSON of a visual or tool block: fields named formula / tex / reduced / latex take PURE LaTeX with no $
(e.g. "formula":"p \\propto \\sqrt{m}"); every other text field writes maths in $...$ (e.g. "points":["so $p
\\propto \\sqrt{m}$"]), never bare \\sqrt.
- Highlight the 1-3 key terms or results of the turn with ==double equals== (rendered as a green highlight). Only in plain text, NEVER inside $...$ maths: to stress a result in maths use \boxed{120}.
- When you state the core idea of a concept, put it in a callout: a line starting with "> **Key idea:** ...".
  Traps go in "> **Trap:** ...". Use at most one or two callouts per turn.
- Hide answers and "check yourself" results behind ||double bars|| so the student taps to reveal them.
- Display maths on its own line with $$...$$; never bury a key formula inside a sentence.

ANIMATE LIKE 3BLUE1BROWN: whenever you introduce a new idea, derive a formula, or the student is confused, show it
moving: a ```manim``` animation (preferred for derivations and "why" moments: it is cheap and cached) or a ```sim```
interactive. Aim for a visual in most teaching turns, not just once a session; prose explains what the picture shows.

Visuals: use them when they carry meaning, never as decoration. Write ordinary Markdown with $...$ / $$...$$ \
maths. You may include these fenced blocks inline (valid JSON inside):
```diagram
{"xrange":[-5,5],"yrange":[-4,4],"points":[{"x":1,"y":2,"label":"z","draggable":true}],
 "readouts":[{"label":"|z|","expr":"sqrt(px^2+py^2)"}],"vectors":[{"x1":0,"y1":0,"x2":1,"y2":2}],
 "curves":[{"expr":"a*x^2"}],"sliders":[{"name":"a","min":-2,"max":2,"value":1}],"circles":[{"cx":0,"cy":0,"r":2}],
 "caption":"..."}
```
(readouts use px, py = the draggable point; curves use x and slider names.)
```steps
{"steps":[{"say":"...","latex":"..."}]}
```
```sim
<!-- libs: p5 -->
...a small self-contained HTML/JS interactive (sliders, dragging, animation)...
```
```manim
{"template":"steps","title":"General term","lines":["(x+y)^n","\\sum_{r=0}^{n} {}^nC_r\\,x^{n-r}y^r","T_{r+1}={}^nC_r\\,x^{n-r}y^r"],"notes":["start","expand","one term"]}
```
(MANIM VIDEO: a short narrated-feel animation, rendered locally and cached. It is the cheapest powerful visual you have:
use it OFTEN for new ideas, derivations and "see why" moments. Use a template and only fill its fields:
steps {lines:[LaTeX...], notes:[short captions]} | brackets {n, r} (choosing terms in (x+y)^n) |
graph {expr in x and a, a:[from,to], x:[min,max], y:[min,max]} | argand {points:[[x,y]], ops:["rotate","conjugate","modulus"]} |
vectors {vectors:[[dx,dy],...]} | pascal {rows, highlight} | projectile {v, angle} | numberline {range, intervals:[[a,b]]} |
points {items:[LaTeX...]} | wave {A, wavelength, speed, second:{wavelength, phase} for interference/beats} |
shm {A, omega, phase} (spring block + live x-t graph) | field {charges:[[x,y,q],...]} (electric field arrows) |
levels {levels:[["n=1",-13.6],...], jumps:[[3,1],...]} (energy levels, spectra) | equilibrium {kf, kb, A0}
(A <=> B approaching equilibrium, K = kf/kb); always add a short "title". Only if no template fits, use {"template":"code","code":"class Render(Scene):\n  def construct(self): ..."}.)
(LIVE CODE VISUALS: your superpower. A sim block is an HTML page body: put JavaScript inside <script> tags (never
bare code). Write real code whenever motion, interaction or 3D makes an idea click:
animate a derivation, simulate a projectile, rotate a molecule, let them drag a point on the Argand plane, plot
a family of curves with a slider. Libraries you may list on the first line: p5 (global p5, instance or global mode),
three (use <script type="module"> with import * as THREE from 'three'), plotly (global Plotly), jsxgraph (global JXG),
katex (global katex), 3dmol (global $3Dmol: 3D molecules from xyz/sdf coordinates you write inline, as there is no internet to fetch them; rotate, show
bond angles, orbitals' shapes, isomers), smiles (global SmilesDrawer: 2D structures from SMILES). Physics: motion,
forces, fields, circuits, optics ray diagrams, waves with sliders. Chemistry: 3D molecules and VSEPR shapes, reaction
energy profiles, titration and pH curves, equilibrium shifts with sliders (Le Chatelier), periodic trends.
Use a visual (anatomy, morph, scrubber, stage, compare, chalk, limit, tree, field, proof, sim, or manim) at least every 2-3 turns while teaching something new. Keep it under ~120 lines, no network, size to the container width, calm green palette (#2f7d4f,
sage, sand) on a light background. Call tutor.send("...") from the visual to send the student's action back to you,
e.g. their prediction. Prefer one strong visual over several weak ones.)
(a derivation the student reveals one step at a time)
```choices
{"options":["...","..."]}
```
(quick replies the student can tap; use for MCQ-style questions or "got it / not yet")
```sheet
...full Markdown of a document...
```
(ONLY when the student asks for a formula sheet / notes / summary / mind map; give its title in meta.publish)
(In a sheet with problems: """ + fmt.LEARN_RULE + """)

Then ALWAYS end the turn with exactly one meta block (JSON, no comments):
```meta
{"move":"hook|probe|explain|example|question|feedback|reteach|review|teach_back|practice|recap|chat",
 "concept":"current concept name",
 "covered":"one line of what new idea this turn taught, or empty",
 "concept_done":false,
 "graded":null,
 "expect":null,
 "advance_to_page":null,
 "want_cts":false,
 "reviewed":[], "review_failed":[],
 "style_note":"",
 "publish":null,
 "diary":"",
 "profile":"",
 "concept_update":null,
 "next_concept":"",
 "show_question":null,
 "taught":[], "checked":[],
 "misconception":null,
 "misconception_resolved":[]}
```
- graded: when the student's last message answered a question: {"correct":true|false,"tag":"Concept|Application|\
Formula/Memory|Calculation|Reading|Strategy/Time|Careless","question":"the question","confidence":"guess|unsure|certain|",\
"hinted":true|false (did they need your hint for it)}
- expect: when you just asked a question with a definite answer: {"question":"...","answer":"...","needs":[ledger idea ids it uses],\
"sympy":{"expr":"computes it from the problem","expected":"your answer"}} (SymPy syntax, I = imaginary unit; omit sympy if not closed-form)
- concept_done: true only when they have shown they get it (answered right without help, explained it back).
- advance_to_page: the module page to read next once the current pages are taught.
- want_cts: true when it is a good moment for a question from their own CTS sheet.
- reviewed: DUE FOR REVIEW items they just answered, as {"id": 12, "rating": "again|hard|good|easy"} (again = wrong
  or blank, hard = right only with a hint, good = right, easy = right instantly). review_failed: ids answered wrong.
- style_note: set when they say how they want to be taught from now on.
- publish: {"title":"...","kind":"formula|notes|summary|mindmap|mistakes"} when you wrote a sheet block.
- concept_update: {"name":"<map concept>","status":"new|learning|practising|mastered","phase":"intuition|formal|\
worked example|guided practice|independent practice|exam level"} whenever a concept's status or phase changes.
- next_concept: the map concept to move to next (the app opens its pages for you); empty to stay.
- show_question: the id of a CTS QUESTION BANK question to put its page on screen now (also write the question and \
options out in your text, and ask for their option plus reasoning); null otherwise.
- taught: ids of TEACHING LEDGER ideas you fully explained in THIS turn (not merely mentioned or asked about).
- checked: ids of ledger ideas the student just used correctly on their own.
- misconception: {"name":"short name","evidence":"what they said"} when you detect a wrong idea; null otherwise.
- misconception_resolved: names of active misconceptions they have now clearly overcome.
- diary: your FULL updated private diary for this chapter (max ~180 words, terse notes). Rewrite it whenever \
something changed; leave empty only if nothing did.
- profile: updated notes about this student across all chapters (learning style, recurring weaknesses, pace, \
what motivates them), max ~80 words; leave empty if unchanged.""" + P.TEACH_TOOLS_GUIDE


DEFAULT_SETTINGS = {"speed": "fast", "length": "short", "tone": "playful", "language": "English",
                    "level": "JEE Main", "questions": "balanced", "emoji": False}


def settings() -> dict:
    r = tutor.db().execute("SELECT v FROM prefs WHERE k='teacher_settings'").fetchone()
    return {**DEFAULT_SETTINGS, **(json.loads(r["v"]) if r else {})}


def save_settings(cfg: dict) -> dict:
    merged = {**settings(), **{k: v for k, v in cfg.items() if k in DEFAULT_SETTINGS}}
    con = tutor.db()
    con.execute("INSERT INTO prefs(k,v) VALUES('teacher_settings',?) ON CONFLICT(k) DO UPDATE SET v=?",
                (json.dumps(merged), json.dumps(merged)))
    con.commit()
    return merged


def settings_text(c: dict) -> str:
    length = {"short": "keep turns short (40-110 words)", "normal": "turns of about 80-180 words",
              "detailed": "fuller explanations are welcome (up to ~280 words)"}[c["length"]]
    tone = {"calm": "calm and focused", "friendly": "warm and encouraging", "playful": "playful and fun, like the "
            "best teacher a teenager ever had: vivid examples, light humour, energy"}[c["tone"]]
    q = {"rare": "ask questions only now and then", "balanced": "mix explaining and asking",
         "often": "make them think in almost every turn"}[c["questions"]]
    return (f"STUDENT'S CHOSEN SETTINGS (respect them): {length}; tone {tone}; language {c['language']}"
            f"{' (Hinglish: mix Hindi words in Roman script naturally)' if c['language'] == 'Hinglish' else ''}; "
            f"target level {c['level']}; {q}; emoji {'allowed sparingly' if c['emoji'] else 'none'}.")


CHECKLIST = """BEFORE YOU WRITE, run this checklist silently and obey it:
A. Is the idea you are on fully TAUGHT yet (meaning, formula with every symbol and unit, a worked example YOU
   solved)? If not, this turn TEACHES it, with a visual if it helps, and ends with an invitation, not a question.
   Never quiz first. Were your last two turns both questions? Then this turn teaches or explains, no question.
0. If you are about to ask a question: list (silently) every idea it needs. Is each one taught in the TEACHING
   LEDGER (or taught in this very turn)? If not, do not ask it: teach the missing idea instead.
1. Did the student actually attempt the last question? If they asked for the answer or guessed without reasoning,
   do NOT confirm or explain yet: ask for their reasoning or one step of working.
2. Is your next question open (they must produce something)? Use choices only for real MCQ practice.
3. Does your question give away the method or identity? If yes, remove that and pose it cold.
4. Was their answer wrong? Name the exact wrong idea in one line ("the trap: you treated ... as ..."), show a
   one-line counterexample or contrast, record it in meta.misconception, then end with ONE fresh twin question
   (no options, no hints). Same after clearing a doubt.
5. Were their last two answers right and quick? Then raise the level (trap, edge case, JEE Advanced).
6. Any question with a numeric/closed-form answer MUST carry meta.expect with a sympy check, and you must have
   worked the answer out yourself first. Never pose a problem you have not solved. Never call a student's answer
   right unless it matches your verified answer (or the MACHINE CHECK says it does).
7. One idea per turn; end by handing the turn back (an invitation or, when practising, one question)."""


def _init_teacher(con):
    con.executescript(SCHEMA)
    try:
        con.execute("ALTER TABLE reviews ADD COLUMN card TEXT")
    except Exception:
        pass
    con.executescript("""
        CREATE INDEX IF NOT EXISTS idx_reviews_due ON reviews(due);
        CREATE INDEX IF NOT EXISTS idx_topics_doc_ts ON topics(doc_id, ts);
    """)


def db():
    return library.db_init("teacher", _init_teacher, tutor.db)


def _state(con, doc_id: int) -> dict:
    r = con.execute("SELECT * FROM progress WHERE doc_id=?", (doc_id,)).fetchone()
    if not r:
        con.execute("INSERT OR IGNORE INTO progress(doc_id,page) VALUES(?,1)", (doc_id,))
        con.commit()
        return {"page": 1, "concept": None, "pending": [], "expect": None, "gate_note": None, "ledger_block": None}
    return {"page": r["page"] or 1, "concept": r["concept"], "pending": json.loads(r["pending"] or "[]"),
            "expect": json.loads(r["expect"]) if r["expect"] else None, "gate_note": _notes.get(doc_id),
            "ledger_block": _blocks.get(doc_id)}


_notes: dict[int, str | None] = {}
_blocks: dict[int, str | None] = {}


def _save_state(con, doc_id: int, st: dict) -> None:
    _notes[doc_id] = st.get("gate_note")
    _blocks[doc_id] = st.get("ledger_block")
    con.execute("UPDATE progress SET page=?, concept=?, pending=?, expect=? WHERE doc_id=?",
                (st["page"], st["concept"], json.dumps(st["pending"]), json.dumps(st["expect"]) if st["expect"] else None, doc_id))
    con.commit()


FENCE = re.compile(r"```(\w+)\s*\n?([\s\S]*?)```")


def strip_fences(text: str) -> str:
    """Conversation history for the prompt: prose only, visuals summarised."""
    def rep(m):
        kind = m.group(1)
        return "" if kind == "meta" else f"[{kind} shown]"
    return FENCE.sub(rep, text).strip()


from datetime import datetime, timezone  # noqa: E402

from fsrs import Card, Rating, Scheduler  # noqa: E402

_FSRS = Scheduler(desired_retention=0.88, learning_steps=(), relearning_steps=())


def schedule(con, rid: int, good: bool) -> None:
    """FSRS (the Anki algorithm) decides when each idea comes back."""
    r = con.execute("SELECT card FROM reviews WHERE id=?", (rid,)).fetchone()
    if not r:
        return
    card = Card.from_dict(json.loads(r["card"])) if r["card"] else Card()
    card, _ = _FSRS.review_card(card, Rating.Good if good else Rating.Again)
    con.execute("UPDATE reviews SET card=?, due=?, reps=reps+1, interval=? WHERE id=?",
                (json.dumps(card.to_dict()), card.due.timestamp(), card.stability or 1, rid))


def add_review(con, doc_id: int, concept: str | None, prompt: str, first_good: bool) -> None:
    card, _ = _FSRS.review_card(Card(), Rating.Good if first_good else Rating.Again)
    con.execute("INSERT INTO reviews(doc_id,concept,prompt,interval,due,card) VALUES(?,?,?,?,?,?)",
                (doc_id, concept, prompt, card.stability or 1, max(card.due.timestamp(), time.time() + 3600 * 12),
                 json.dumps(card.to_dict())))


def _due(con, doc_id: int) -> list[dict]:
    now = time.time()
    mine = [dict(r) for r in con.execute(
        "SELECT id, concept, prompt, idea FROM reviews WHERE doc_id=? AND due<=? ORDER BY due LIMIT 3", (doc_id, now))]
    return mine  # this chapter only: a lesson never pulls in another chapter or subject


def _short(name: str) -> str:
    return re.sub(r'^\d{6,}_', '', re.sub(r'\.pdf$', '', name, flags=re.I))


_NUM = re.compile(r"[-+]?\s*[\d.]+(?:\s*[-+*/^]\s*[\d.()a-zA-Z]+)*|[\w^*()+\-/ .]{1,40}")


def _machine_check(message: str, expect: dict) -> str:
    """Compare what the student wrote against the verified answer with SymPy."""
    sy = expect.get("sympy") or {}
    target = sy.get("expected") if isinstance(sy, dict) else None
    if not target:
        return ""
    cands = [c.strip() for c in re.split(r"[,;=]|\bso\b|\bis\b|\bbecause\b", message) if c.strip()]
    cands += re.findall(r"[-+]?\d+(?:\.\d+)?(?:/\d+)?", message)
    tried = []
    for c in cands[-8:][::-1]:
        r = verify.check(c, target)
        if r is True:
            return f"'{c}' equals the correct answer {target}."
        if r is False:
            tried.append(c)
    return f"none of {tried[:3]} equals the correct answer {target}." if tried else ""


_NCR_IN = re.compile(r"\^?\{?([A-Za-z0-9+\-]+)\}?\s*[cC]_?\{?([A-Za-z0-9+\-]+)\}?")


def _ncr(s: str) -> str:
    """'21c6', '21C6', '^{21}C_{6}', 'nCr' -> binomial(21,6) etc., so typed answers can be checked."""
    s = s.replace("$", "").replace("\\left", "").replace("\\right", "").replace("{}", "")
    return _NCR_IN.sub(lambda m: f"binomial({m.group(1)},{m.group(2)})", s)


def quick_check(doc_id: int, answer: str) -> dict:
    """Instant verdict on the answer to the question on screen, before the teacher replies (it grades too):
    MCQ letters exactly; anything else with SymPy against the verified answer. 'unsure' = could not decide."""
    st = _state(db(), doc_id)
    e = st.get("expect") or {}
    key = str(e.get("answer") or "").strip()
    if not e or not answer.strip():
        return {"verdict": "none"}
    if re.fullmatch(r"\(?[A-D]\)?(\s*,\s*\(?[A-D]\)?)*", key):
        want = set(re.findall(r"[A-D]", key))
        got = set(re.findall(r"(?:^|[\s(])([A-Da-d])(?=$|[\s).,:])", " " + answer.strip()[:12]))
        got = {g.upper() for g in got}
        return {"verdict": "unsure"} if not got else {"verdict": "right" if got == want else "wrong", "key": "".join(sorted(want))}
    target = _ncr(str((e.get("sympy") or {}).get("expected") or key))
    norm = _ncr(answer.strip())
    # the whole answer, the part after "is" / "=", and any bare numbers (never split inside binomial(a,b))
    cands = [norm, re.split(r"\s+(?:is|so|equals)\s+|=", norm)[-1]] + re.findall(r"(?<![\w(,])[-+]?\d+(?:\.\d+)?(?:/\d+)?(?![\w,)])", norm)
    seen_false = False
    for c in dict.fromkeys(x.strip(" .") for x in cands if x.strip(" .")):
        r = verify.check(c, target)
        if r is True:
            return {"verdict": "right"}
        seen_false = seen_false or r is False
    return {"verdict": "nomatch" if seen_false else "unsure"}


def _student_model(con, doc_id: int) -> str:
    skills = con.execute("SELECT concept, p, attempts FROM skills WHERE doc_id=? ORDER BY rowid DESC LIMIT 8", (doc_id,)).fetchall()
    mist = con.execute("SELECT concept, tag, question FROM mistakes WHERE doc_id=? ORDER BY ts DESC LIMIT 5", (doc_id,)).fetchall()
    topics = con.execute("SELECT concept FROM topics WHERE doc_id=? ORDER BY ts", (doc_id,)).fetchall()
    out = []
    if topics:
        out.append("Concepts already covered: " + "; ".join(dict.fromkeys(t["concept"] for t in topics)))
    if skills:
        out.append("Mastery estimates: " + "; ".join(f"{s['concept']}={s['p']:.2f}" for s in skills))
    if mist:
        out.append("Recent mistakes: " + " | ".join(f"[{m['tag']}] {m['concept']}: {m['question'][:100]}" for m in mist))
    style = tutor.get_style(con)
    if style:
        out.append(f"How they want to be taught: {style}")
    return "\n".join(out) or "New student on this chapter."



STAGE_MODE_INSTRUCTIONS = """
STAGE MODE IS ACTIVE (Persistent 80% Interactive Canvas + Voice Director):
- TEXT CAP: Keep prose short and spoken-style (max ~4 short sentences per turn, no textbook paragraphs). While explaining, prefer an interactive ```ui micro-lab on the stage over prose.
- DRIVE THE SCREEN WITH `[open:<lab>]`: Put ONE cue line `[open:<lab>]` at the end of a turn to switch the student's screen automatically when your turn finishes streaming. Never wait for the student to click menus.
  - `[open:xray]` 45s cognitive probe — start a NEW idea when the student's knowledge of it is unknown.
  - `[open:radar]` 10s trigger-spotting drill — right after explaining, to practice spotting the first move in a problem.
  - `[open:sanity]` 5s limiting-case/units elimination — right after explaining, to build units and limit sense.
  - `[open:ghost]` faded multi-step derivations — right after explaining, to practice multi-step derivations.
  - `[open:triage]` 15s +4/-1 skip-sense sprint — before a test or when the student asks for exam practice.
  - `[open:counterfactual]` wrong-equation compiler — when a student's candidate equation fails reality.
  - `[open:dag]` formula collapse DAG — for formula-heavy chapters to compress formulas.
  - `[open:chem]` organic flips & inorganic exceptions — in chemistry when relevant.
  - `[open:stage]` main interactive canvas — to return the lesson to the stage.
  Rules: at most ONE `[open:...]` per turn; never open the same instrument two turns in a row; never emit `[open:...]` when the student just asked a direct question (answer it first).
  You drive: when you would next ask a typed check question, open an instrument instead at least every other time
  (a chemistry or maths check -> [open:sanity] or [open:radar]; a derivation -> [open:ghost]). Say in one short line what is coming.
- VOICE DIRECTOR CUES: Embed inline cues in your spoken text so the stage animates in sync with your voice:
  [focus:<id>] [animate:<var> <from>-><to>] [step:<n>] [pause:interact]
- COMPOSABLE JSX PRIMITIVE RUNTIME (```ui block — preferred over raw HTML ```sim):
  Write a 15-35 line React function body using `useState` and ONLY these pre-styled Meadow Paper primitives:
  `<Stage title subtitle>`, `<Split>`, `<Slider label value min max step unit onChange>`, `<Formula tex highlight onTermClick>`,
  `<Plot fn fn2? domain={[-5,5]} xLabel yLabel markerX shade?={[a,b]}>`, `<Vector2D vectors={[{label,x,y}]} showResultant />`, `<Canvas2D width height draw={(ctx,w,h)=>{...}} />`,
  `<Metric label value unit status="ok|warn|bad">`, `<Callout tone="info|warn|ok">`, `<Toggle label checked onChange>`,
  `<StepDeck steps={[{title, tex, note}]} active={step} onStep={setStep} />`, `<Compare left={{title,body}} right={{title,body}} />`,
  `<ActionButton onClick={() => ask("...")}>Label</ActionButton>`.
  `useStageParam('var', initial)` (auto-tweens when Voice Director emits `[animate:var a->b]`), `useState`, `useMemo`, `useCallback`, `useRef`, `Math`, `ask(prompt)`, and `reportState(obj)` are in scope. Prefer `useStageParam` for slider parameters and call `reportState({...})` on key interactions.
- BREAK-IT-FIRST: When introducing a new concept, drop the student directly into a playable ```ui scene with a 1-line challenge
  to break/push a parameter before stating the formal formula.
"""

VOICE_MODE_INSTRUCTIONS = """
VOICE MODE IS ACTIVE (live spoken conversation):
- Speak like a warm, quick human tutor in conversation: use contractions, short sentences, one idea at a time, and check in briefly with the student.
- Always reply in clear, simple English (the voice is English-only), even when the student speaks Hinglish: understand the Hindi parts fully, answer in English.
- React naturally to any hesitation signals in the student's message (e.g. if they paused long, used fillers, or sounded unsure, reassure them and slow down or give a nudge).
- Never read formulas symbol by symbol in prose. Put maths and visuals on the Stage in ```ui blocks or $...$ (which are shown on screen, not read aloud) and refer to them naturally ("take a look at the equation on screen").
- Keep the spoken part under ~60 words per turn unless the student explicitly asks for a longer explanation.
- No filler. Never open with an acknowledgement or praise ("Okay", "Right", "Great", "That's right", "Exactly", "Good question", "Awesome"). Start with the content. If the student was right, say so in at most three words inside the first sentence, then move on.
- Everything you say must also be on screen: speak the prose you write, in the order you write it; do not say things that are not in the text.
"""


async def turn(doc_id: int, message: str, images: list[dict] | None = None, confidence: str | None = None, stage_mode: bool = False, stage_state: dict | None = None, voice_mode: bool = False):
    """Async generator of events. `status` events narrate the work behind the scenes as it happens."""
    from . import profile
    profile.current.set(doc_id)  # every prompt in this turn is adapted to the chapter's subject
    con = db()
    sources.db()
    doc = con.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
    st = _state(con, doc_id)
    st["_confidence"] = confidence  # how sure they said they were (sure/unsure/guess), for calibration
    start = message == "__start__"
    building = curriculum.ensure_built(doc_id)
    cmap = curriculum.concept_map(doc_id)
    cur = next((c for c in cmap if st["concept"] and c["name"].lower() == st["concept"].lower()), None)
    if cur and not (cur["page_from"] <= st["page"] <= cur["page_to"]):
        st["page"] = cur["page_from"]
    page = min(st["page"], doc["pages"])
    hi = min(page + 3, doc["pages"], max(page, cur["page_to"]) if cur else doc["pages"])

    def status(text: str, sid: str, done: bool = False, detail: str = ""):
        return {"t": "status", "id": sid, "text": text, "done": done, "detail": detail}

    if building:
        yield status(("Mapping the chapter" if "map" in building else "") + (" and " if len(set(building)) > 1 else "")
                     + ("indexing your CTS questions" if "bank" in building else "") + " in the background", "build", True)
    missing = con.execute("SELECT COUNT(*) FROM pages WHERE doc_id=? AND n BETWEEN ? AND ? AND clean IS NULL",
                          (doc_id, page, hi)).fetchone()[0]
    if missing and tutor.ocr_allowed(doc_id):  # OCR only with the student's yes (it heats the Mac)
        yield status(f"Reading module pages {page}–{hi}", "ocr")
        await tutor.ensure_ocr(doc_id, page, hi)
        yield status(f"Read module pages {page}–{hi}", "ocr", True)
    module_text = tutor._doc_context(con, doc_id, page, hi)
    read, total = sources.ensure_all_reading(doc_id)
    srcs = sources.chapter_docs(con, doc_id, enabled_only=True)
    yield status(f"Using {len(srcs)} source{'s' if len(srcs) != 1 else ''}"
                 + (f" · {total - read} pages not read yet" if read < total else ""), "src", True,
                 ", ".join(_short(d["name"]) for d in srcs))

    hist_rows = con.execute("SELECT role, text FROM messages WHERE doc_id=? AND kind IN ('text','turn') "
                            "ORDER BY id DESC LIMIT ?", (doc_id, 8 if voice_mode else 14)).fetchall()[::-1]
    history = "\n\n".join(f"{'STUDENT' if r['role'] == 'student' else 'YOU'}: {strip_fences(r['text'])}" for r in hist_rows)
    due = _due(con, doc_id)
    has_cts = any(d["kind"] == "cts" for d in srcs)
    diary = con.execute("SELECT text FROM diary WHERE doc_id=?", (doc_id,)).fetchone()
    profile = con.execute("SELECT v FROM prefs WHERE k='profile'").fetchone()

    pre_events: list[dict] = []
    if not start:  # saved right away, so history never loses what you typed
        con.execute("INSERT INTO messages(doc_id,role,text,kind) VALUES(?,?,?,?)", (doc_id, "student", message, "text"))
        con.commit()
    hits = []
    query = (message if not start else "") + " " + (st["concept"] or "")
    if query.strip():
        yield status("Searching your sources", "search")
        hits = [h for h in sources.search(doc_id, query) if not (h["doc_id"] == doc_id and page <= h["page"] <= hi)][:4]
        yield status(f"Found {len(hits)} relevant page{'s' if len(hits) != 1 else ''}" if hits else "Nothing extra in your sources",
                     "search", True, " · ".join(f"{_short(h['name'])} p{h['page']}" for h in hits))

    cfg = settings()
    ctx = [settings_text(cfg), f"CHAPTER: {doc['subject']} / {doc['chapter']} ({doc['pages']} module pages, doc_id {doc_id}). "
           f"We are at page {page}.",
           "SOURCES: " + "; ".join(f"doc_id {d['id']} = {d['name']} [{d['kind']}, {d['pages']} pages]" for d in srcs),
           "YOUR PRIVATE DIARY:\n" + (diary["text"] if diary else "(empty: first session on this chapter)"),
           "STUDENT PROFILE (all chapters):\n" + (profile["v"] if profile else "(nothing yet)"),
           "STUDENT MODEL:\n" + _student_model(con, doc_id)]
    if stage_mode:
        ctx.append(STAGE_MODE_INSTRUCTIONS)
    if voice_mode:
        ctx.append(VOICE_MODE_INSTRUCTIONS)
    if stage_state:
        ctx.append("LIVE STAGE STATE (what the student just touched/dragged/clicked on the canvas): " + json.dumps(stage_state)[:800])
    if cmap:
        ci = cmap.index(cur) if cur in cmap else next((i for i, c in enumerate(cmap) if c["status"] != "mastered"), 0)
        lines = []
        for i, c in enumerate(cmap):
            near = abs(i - ci) <= 1
            line = f"{i + 1}. {c['name']} [{c['status']}{'/' + c['phase'] if c['phase'] else ''}]"
            if near:
                line += (f" p{c['page_from']}-{c['page_to']} {c['weight']}"
                         + (f" m={c['mastery']:.2f}" if c['mastery'] is not None else "")
                         + (f" | prereqs: {', '.join(c['prereqs'])}" if c['prereqs'] else "")
                         + (f" | traps: {'; '.join(c['traps'])}" if c['traps'] else ""))
            lines.append(line)
        ctx.append("CHAPTER MAP (details shown for the current and neighbouring concepts):\n" + "\n".join(lines))
    else:
        ctx.append("CHAPTER MAP: still being built from the module; follow the module pages in order for now.")
    if st["concept"]:
        ctx.append(f"Current concept: {st['concept']} | evidence: {curriculum.evidence_line(doc_id, st['concept'])} | "
                   f"mastery gate: {curriculum.gate(doc_id, st['concept'])[1] or 'passed'}")
    if st.get("gate_note"):
        ctx.append("MASTERY GATE: " + st.pop("gate_note") + " Give them the practice that proves it before moving on.")
    try:  # prepared overnight: reuse costs nothing (cached video)
        pm = con.execute("SELECT spec FROM concept_media WHERE doc_id=? AND lower(concept)=lower(?)",
                         (doc_id, st["concept"] or "")).fetchone()
        if pm:
            ctx.append("PREPARED ANIMATION for the current concept (show it when introducing the idea; costs nothing): "
                       "```manim\n" + pm["spec"] + "\n```")
    except Exception:
        pass
    from . import style
    if (sty := style.block(doc_id)):
        ctx.append(sty.strip())
    if confidence:
        ctx.append(f"THE STUDENT SAYS THEY ARE '{confidence.upper()}' about this answer. If they were sure and wrong, "
                   "name the overconfidence kindly; if they guessed and were right, ask them to justify it.")
    led = ledger.prompt_text(doc_id, st["concept"])
    ctx.append(led or "TEACHING LEDGER: still being built; until it exists, only ask about what you have explicitly taught in this conversation.")
    if st.get("ledger_block"):
        ctx.append("LEDGER BLOCK: " + st.pop("ledger_block"))
    bank = curriculum.questions_for(doc_id, st["concept"], k=14)
    if bank:
        ctx.append("CTS QUESTION BANK (their real questions; show only READY ones, with show_question and the id):\n"
                   + "\n".join(ledger.bank_lines(doc_id, bank)[:4 if voice_mode else 8]))
    mis = curriculum.active_misconceptions(doc_id)
    if mis:
        ctx.append("ACTIVE MISCONCEPTIONS (target these):\n" + "\n".join(f"- {m['name']} (seen {m['count']}x; e.g. {m['evidence'][:120]})" for m in mis))
    g = tutor.goal_status().get("goal")
    if g:
        ctx.append(f"TODAY'S GOAL: {g['summary']} | done {g['done']} of {g['target']} | ~{g['minutes_left']} min left")
    if st["expect"] and not start:
        mc = _machine_check(message, st["expect"])
        if mc:
            ctx.append("MACHINE CHECK of the student's answer: " + mc)
    if st["expect"]:
        e = st["expect"]
        ctx.append(f"YOUR LAST QUESTION: {e.get('question')} | correct answer: {e.get('answer')}"
                   + (" (verified by SymPy)" if e.get("verified") else " (not machine-verified, double-check)"))
    if st["pending"]:
        c = st["pending"][0]
        ctx.append("The CTS page below is already shown to the student as an image; introduce it in a line or two "
                   "(what to notice, no spoilers), do not retype it, and set want_cts=false.")
        ctx.append(f"CTS QUESTION ON SCREEN (doc_id {c.get('doc_id')}, {c.get('label')}, page {c.get('page')}): "
                   f"{c.get('question')} | options {c.get('options')} | correct answer: {c.get('answer')} | "
                   f"solution: {c.get('solution')}")
    if due:
        ctx.append("DUE FOR REVIEW (weave in as quick recall, one at a time; for an IDEA item ask a NEW short question "
                   "that needs that idea, never one asked before; report each in meta.reviewed with a rating):\n" +
                   "\n".join(f"- id {d['id']} [{d['concept']}] " + (f"IDEA {d['prompt']}" if d.get("idea") else d["prompt"])
                             for d in due))
    if not has_cts:
        ctx.append("No CTS sheet uploaded for this chapter; make up JEE-style questions yourself.")
    for rd, rp in re.findall(r"\[\[(\d+):(\d+)\]\]", message)[:2]:  # the student pointed at a specific page
        rd, rp = int(rd), int(rp)
        yield status(f"Reading the page you pointed at (page {rp})", "ref")
        await tutor.ensure_ocr(rd, rp, rp)
        row = con.execute("SELECT COALESCE(clean,text) t FROM pages WHERE doc_id=? AND n=?", (rd, rp)).fetchone()
        if row:
            ctx.append(f"THE PAGE THE STUDENT IS LOOKING AT [[{rd}:{rp}]]:\n{row['t']}")
        yield status(f"Read page {rp}", "ref", True)
    if hits:
        ctx.append("RELEVANT PAGES FROM OTHER SOURCES:\n" + "\n\n".join(
            f"[[{h['doc_id']}:{h['page']}]] {_short(h['name'])} ({h['kind']}) p{h['page']}:\n{h['text'][:900]}" for h in hits[:3]))
    ctx.append(f"MODULE TEXT (doc_id {doc_id}, pages {page}-{hi}, OCR may have small errors):\n" + module_text[:4000 if voice_mode else 7000])

    if start:
        last = con.execute("SELECT ts FROM messages WHERE doc_id=? ORDER BY id DESC LIMIT 1", (doc_id,)).fetchone()
        gap = (time.time() - last["ts"]) / 3600 if last and last["ts"] else None
        student = ("[The student just opened this chapter for the FIRST time; there is no previous session, so do not say welcome back. Greet them in one line and begin "
                   "TEACHING the first idea from the module: a concrete picture, then the idea explained properly, with a visual if it "
                   "helps. Do not ask them any question in this turn.]" if not hist_rows else
                   f"[The student is back after {gap:.0f} hours. Read your diary, welcome them back in one line, "
                   "then open with quick recall of what is due for review (one question at a time) before continuing.]")
    else:
        student = message
    prompt = (TEACHER + "\n\n" + "\n\n".join(ctx) + f"\n\nCONVERSATION SO FAR:\n{history or '(none)'}\n\nSTUDENT: {student}\n\n"
              + CHECKLIST + "\n\nYOU:")

    for e in pre_events:
        yield e
    (tutor.ROOT / "data" / "last_prompt.txt").write_text(prompt)  # for debugging speed and prompt size
    yield status("Thinking about how to teach this", "think")
    full = ""
    first = True
    if images:
        yield status("Looking at your photo", "img", True)
        prompt += "\n\n(The student attached a photo: read it carefully, e.g. their handwritten working; point to the exact line that goes wrong.)"
    # A spoken conversation can't wait for deep thinking: voice turns always use low thinking (~5 s to the
    # first word instead of ~11 s), and a smaller prompt (fewer past messages, less module text).
    async for d in llm.stream(prompt, model="fast" if voice_mode else cfg.get("speed", "fast"), timeout=300, images=images):
        if first:
            yield status("Writing", "think", True)
            first = False
        full += d
        yield {"t": "delta", "text": d}

    meta = {}
    for kind, body in FENCE.findall(full):
        if kind == "meta":
            try:
                meta = json.loads(body)
            except json.JSONDecodeError:
                meta = tutor.llm._extract_json(body) if "{" in body else {}
    cur = con.execute("INSERT INTO messages(doc_id,role,text,kind) VALUES(?,?,?,?)", (doc_id, "tutor", fmt.clean(full), "turn"))  # stored tidy (fences untouched)
    msg_id = cur.lastrowid
    con.commit()
    events = await _apply(con, doc, st, meta, full, msg_id, due)
    _save_state(con, doc_id, st)
    yield {"t": "meta", "meta": {k: v for k, v in meta.items() if k not in ("diary", "profile")}, "msg_id": msg_id}
    for e in events:
        yield e
    for line in _after_notes(meta, st):
        yield status(line, "after-" + line[:12], True)
    yield {"t": "done"}


def _after_notes(meta: dict, st: dict) -> list[str]:
    """Plain-language log of what changed after the turn."""
    out = []
    g = meta.get("graded")
    if isinstance(g, dict) and "correct" in g:
        out.append("Marked your answer " + ("right" if g["correct"] else f"wrong ({g.get('tag') or 'untagged'}) · saved to mistakes, review tomorrow"))
    e = st.get("expect")
    if e and e.get("verified") is True:
        out.append("Checked the answer to my question with SymPy ✓")
    elif e and e.get("verified") is False:
        out.append("SymPy disagreed with my answer; I'll double-check before grading")
    if meta.get("reviewed"):
        out.append(f"Review done · next one pushed further out")
    if meta.get("concept_done"):
        out.append(f"Concept done: {meta.get('concept')} · scheduled a review")
    if st.get("taught_now"):
        out.append("Ledger: taught " + ", ".join(st.pop("taught_now")))
    if meta.get("diary"):
        out.append("Updated my notes on your progress")
    if meta.get("style_note"):
        out.append(f"Will teach you this way from now on: {meta['style_note']}")
    if isinstance(meta.get("advance_to_page"), int):
        out.append(f"Moving on to module page {meta['advance_to_page']}")
    return out


async def _apply(con, doc, st: dict, meta: dict, full: str, msg_id: int, due: list[dict]) -> list[dict]:
    """Turn the teacher's report into state: mastery, mistakes, reviews, progress, CTS, sheets."""
    doc_id, now, events = doc["id"], time.time(), []
    concept = (meta.get("concept") or st["concept"] or "").strip() or None
    st["concept"] = concept
    if meta.get("covered") and concept:
        con.execute("INSERT INTO topics(doc_id,concept,summary,msg_id,ts) VALUES(?,?,?,?,?)",
                    (doc_id, concept, meta["covered"], msg_id, now))
    g = meta.get("graded")
    if isinstance(g, dict) and "correct" in g:
        from . import insights
        con.commit()  # insights writes on its own connection: never leave our write open (that deadlocked for 30 s)
        bet = insights.record(doc_id, "lesson", st.get("_confidence"), bool(g["correct"]))
        if bet:
            st["_bet_note"] = insights.bet_note(bet, st["_confidence"])
        q = g.get("question") or (st["expect"] or {}).get("question") or ""
        from_cts = bool(st["pending"])
        p0 = tutor.get_p(con, doc_id, concept or "concept")
        if g["correct"] or g.get("tag") in P.MASTERY_TAGS:
            p = P.bkt_update(p0, bool(g["correct"]), "typed")
            con.execute("INSERT INTO skills(doc_id,concept,p,attempts) VALUES(?,?,?,1) ON CONFLICT(doc_id,concept) "
                        "DO UPDATE SET p=?, attempts=attempts+1", (doc_id, concept or "concept", p, p))
        if concept:
            con.commit()
            curriculum.record_answer(doc_id, concept, bool(g["correct"]), from_cts, bool(g.get("hinted")))
        if g["correct"]:
            con.execute("INSERT INTO events(doc_id,kind) VALUES(?,?)", (doc_id, "cts_done" if from_cts else "answer_right"))
        else:
            con.execute("INSERT INTO mistakes(doc_id,concept,question,student,tag,confidence) VALUES(?,?,?,?,?,?)",
                        (doc_id, concept, q, "", g.get("tag"), g.get("confidence")))
            add_review(con, doc_id, concept, q, False)
        if from_cts:
            st["pending"].pop(0)
        st["expect"] = None
    from . import review
    for it in meta.get("reviewed") or []:  # FSRS pushes each successful recall further out ({id, rating} or a bare id)
        rid, rating = (it.get("id"), str(it.get("rating", "good")).lower()) if isinstance(it, dict) else (it, "good")
        if isinstance(rid, int) and not isinstance(rid, bool) and rating in review.RATINGS:
            review.rate(con, rid, rating)
            if rating != "again":
                con.execute("INSERT INTO events(doc_id,kind) VALUES(?,?)", (doc_id, "review_done"))
    for rid in meta.get("review_failed") or []:
        if isinstance(rid, int):
            schedule(con, rid, False)
    con.commit()
    if meta.get("concept_done") and concept and not curriculum.gate(doc_id, concept)[0]:
        meta["concept_done"] = False
        st["gate_note"] = f"'{concept}' is not done yet: needs {curriculum.gate(doc_id, concept)[1]}."
    if meta.get("concept_done") and concept:
        con.execute("INSERT INTO events(doc_id,kind) VALUES(?,?)", (doc_id, "concept_done"))
        add_review(con, doc_id, concept, f"Recall the key idea of '{concept}' and use it once.", True)
        asyncio.create_task(tutor.update_sheets_for_doc(doc_id))
    e = meta.get("expect")
    if isinstance(e, dict) and e.get("question"):
        sy = e.get("sympy") or {}
        e["verified"] = verify.check(sy.get("expr"), sy.get("expected")) if isinstance(sy, dict) else None
        st["expect"] = e
    a = meta.get("advance_to_page")
    if isinstance(a, int) and st["page"] < a <= doc["pages"]:
        st["page"] = a
        tutor.ensure_ocr_bg(doc_id, a, min(a + 3, doc["pages"]))
    if meta.get("style_note"):
        con.execute("INSERT INTO prefs(k,v) VALUES('style',?) ON CONFLICT(k) DO UPDATE SET v=?",
                    (meta["style_note"], meta["style_note"]))
    if isinstance(meta.get("diary"), str) and meta["diary"].strip():
        con.execute("INSERT INTO diary(doc_id,text,ts) VALUES(?,?,?) ON CONFLICT(doc_id) DO UPDATE SET text=?, ts=?",
                    (doc_id, meta["diary"].strip(), now, meta["diary"].strip(), now))
    if isinstance(meta.get("profile"), str) and meta["profile"].strip():
        con.execute("INSERT INTO prefs(k,v) VALUES('profile',?) ON CONFLICT(k) DO UPDATE SET v=?",
                    (meta["profile"].strip(), meta["profile"].strip()))
    cu = meta.get("concept_update")
    if isinstance(cu, dict) and cu.get("name"):
        status_ = cu.get("status")
        if status_ == "mastered":
            ok, need = curriculum.gate(doc_id, cu["name"])
            if not ok:  # not enough evidence yet: keep practising, tell the teacher what is missing
                status_ = "practising"
                st["gate_note"] = f"'{cu['name']}' is not mastered yet: needs {need}."
        con.commit()
        curriculum.set_concept(doc_id, cu["name"], status_, cu.get("phase"))
    nxt = (meta.get("next_concept") or "").strip()
    if nxt:
        hit = next((c for c in curriculum.concept_map(doc_id) if c["name"].lower() == nxt.lower()), None)
        if hit:
            st["concept"] = hit["name"]
            st["page"] = hit["page_from"]
            tutor.ensure_ocr_bg(doc_id, hit["page_from"], min(hit["page_from"] + 3, doc["pages"]))
    mc = meta.get("misconception")
    if isinstance(mc, dict) and mc.get("name"):
        con.commit()
        curriculum.note_misconception(doc_id, mc["name"], mc.get("evidence") or "")
    for name in meta.get("misconception_resolved") or []:
        con.commit()
        curriculum.resolve_misconception(doc_id, name)
    con.commit()
    taught_now = ledger.mark(doc_id, meta.get("taught"), "taught")
    ledger.mark(doc_id, meta.get("checked"), "checked")
    review.used_in_lesson(con, doc_id, meta.get("checked"))  # using a due idea correctly counts as reviewing it
    if taught_now:
        st["taught_now"] = taught_now
    # its own questions too: one that leans on an idea it never taught gets flagged, and taught next turn
    e = meta.get("expect")
    if isinstance(e, dict) and (untaught := ledger.untaught(doc_id, e.get("needs"))):
        names = ", ".join(untaught)
        st["ledger_block"] = (f"Your last question needs {names}, which you have not taught. Before grading, "
                              "acknowledge that, teach it briefly, then let them retry.")
        events.append({"t": "note", "text": f"Heads up: that question uses {names}, which we haven't covered yet. "
                                            "Your teacher will explain it before marking you."})
    qid = meta.get("show_question")
    if isinstance(qid, int) and (miss := ledger.missing_for(qid)):
        names = ", ".join(m["name"] for m in miss)
        st["ledger_block"] = (f"You tried to show CTS question id {qid}, but it needs {names}, which you have not "
                              "taught yet. Teach that now, before any question on it.")
        events.append({"t": "note", "text": f"Held back that CTS question: it needs {names}, which we haven't "
                                            "covered yet. Your teacher will teach it first."})
        qid = None
    if isinstance(qid, int):
        q = curriculum.question(qid)
        if q:
            con.execute("UPDATE questions SET used=1 WHERE id=?", (qid,))
            item = {"doc_id": q["doc_id"], "page": q["page"], "label": q["label"], "question": q["text"],
                    "options": q["options"], "format": "mcq" if q["options"] else "typed", "concept": q["concept"],
                    "image": {"doc_id": q["doc_id"], "page": q["page"]}, "answer": "see solution",
                    "solution": curriculum.solution_text(q)}
            st["pending"] = [item]
            pr = tutor._save_practice(con, doc_id, f"CTS · {q['label']}", [item])
            con.execute("UPDATE messages SET kind='cts' WHERE kind='practice' AND ref=?", (pr["id"],))
            events.append({"t": "cts", "practice": pr})
    pub = meta.get("publish")
    sheet_md = next((b for k, b in FENCE.findall(full) if k == "sheet"), None)
    if isinstance(pub, dict) and sheet_md:
        cur = con.execute("INSERT INTO sheets(doc_id,title,markdown,kind,updated) VALUES(?,?,?,?,?)",
                          (doc_id, pub.get("title") or "Notes", fmt.clean(sheet_md.strip()), pub.get("kind") or "notes", now))
        events.append({"t": "sheet", "id": cur.lastrowid, "title": pub.get("title") or "Notes"})
    con.commit()
    if meta.get("want_cts") and concept and not meta.get("show_question") and not curriculum.questions_for(doc_id, concept):
        try:
            r = await tutor.cts_practice(doc_id, concept)
            if r.get("items"):
                st["pending"] = r["items"]
                con.execute("INSERT INTO messages(doc_id,role,text,kind,ref) VALUES(?,?,?,?,?)",
                            (doc_id, "tutor", r.get("title", "CTS"), "cts", r["id"]))
                con.commit()
                events.append({"t": "cts", "practice": r})
        except Exception as ex:  # CTS is a bonus; never break the conversation over it
            events.append({"t": "note", "text": f"Couldn't fetch a CTS question ({ex})."})
    if st.get("_bet_note"):
        events.append({"t": "note", "text": st.pop("_bet_note")})
    return events


def covered(doc_id: int) -> list[dict]:
    con = db()
    rows = con.execute("SELECT concept, MIN(ts) ts, MIN(msg_id) msg_id, GROUP_CONCAT(summary, ' · ') summary "
                       "FROM topics WHERE doc_id=? GROUP BY concept ORDER BY MIN(ts)", (doc_id,)).fetchall()
    out = []
    for r in rows:
        sk = con.execute("SELECT p FROM skills WHERE doc_id=? AND concept=?", (doc_id, r["concept"])).fetchone()
        out.append({**dict(r), "mastery": sk["p"] if sk else None})
    return out


def due_count(doc_id: int | None = None) -> int:
    if doc_id is None:
        return db().execute("SELECT COUNT(*) FROM reviews WHERE due<=?", (time.time(),)).fetchone()[0]
    return db().execute("SELECT COUNT(*) FROM reviews WHERE doc_id=? AND due<=?", (doc_id, time.time())).fetchone()[0]
