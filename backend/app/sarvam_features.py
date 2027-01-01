"""Meadow Tutor's Sarvam feature layer: every studying feature mapped to its Sarvam product.

The Dec 25 mandate names nine core features and asks for more, built creative and scored
harsh. Each feature here is a small, testable unit against the provider in sarvam.py:
keyless where the logic is pure, mock-driven where Sarvam thinks, and live the moment
SARVAM_API_KEY lands. Nothing here talks to the network in mock mode.

Feature -> product map (the mandate's five):
    voice revision        Saaras STT + sarvam-105b + Bulbul TTS
    photo-of-notes->quiz  Document AI/Vision + sarvam-105b
    Hinglish ELI5         sarvam-105b + Mayura translate
    spaced repetition     pure logic (keyless) + Bulbul for audio prompts
    step-by-step doubts   sarvam-105b (+ Saaras when the doubt is spoken)
    JEE exam mode         pure logic (keyless); 105b generates the bank
    teach-back mode       Saaras STT + sarvam-105b grading
    mistake diary         pure logic (keyless); 105b writes the narrative
    daily 5-min audio     Bulbul TTS over the SRS due queue
"""

from __future__ import annotations

import json
import re

from .hinglish import hinglishify
import time
from datetime import datetime, timezone
from pathlib import Path

from . import sarvam
from .sarvam import get_provider


# --- the feature registry -----------------------------------------------------------

FEATURES = {
    "voice_revision":        {"products": ["saaras:v4", "sarvam-105b", "bulbul:v4-flash"], "keyless": "mock"},
    "notes_to_quiz":         {"products": ["sarvam-vision-v1", "sarvam-105b"],              "keyless": "mock"},
    "eli5_hinglish":         {"products": ["sarvam-105b", "mayura:v1"],                     "keyless": "mock"},
    "spaced_repetition":     {"products": [],                                               "keyless": "full"},
    "doubt_solver":          {"products": ["sarvam-105b"],                                  "keyless": "mock"},
    "jee_exam_mode":         {"products": [],                                               "keyless": "full"},
    "teach_back":            {"products": ["saaras:v4", "sarvam-105b"],                     "keyless": "mock"},
    "mistake_diary":         {"products": [],                                               "keyless": "full"},
    "daily_audio_revision":  {"products": ["bulbul:v4-flash", "sarvam-105b"],               "keyless": "mock"},
    # creative set, harsh-scored Dec 25 (see docs/sarvam-plan.md):
    "mistake_heatmap":       {"products": [],                                               "keyless": "full"},
    "exam_countdown":        {"products": [],                                               "keyless": "full"},
    "cheat_sheet":           {"products": ["sarvam-105b"],                                  "keyless": "mock"},
    "panic_mode":            {"products": ["sarvam-105b", "bulbul:v4-flash"],               "keyless": "mock"},
    "marking_scheme_sim":    {"products": ["sarvam-105b"],                                  "keyless": "mock"},
    "audio_flashcards":      {"products": ["bulbul:v4-flash"],                              "keyless": "mock"},
    "explanation_ladder":    {"products": ["sarvam-105b", "mayura:v1"],                     "keyless": "mock"},    "free_recall":           {"products": ["sarvam-105b"],                                  "keyless": "mock"},
    "formula_drill":         {"products": ["sarvam-105b"],                                 "keyless": "mock"},
    "myth_check":             {"products": ["sarvam-105b"],                                 "keyless": "mock"},
}


def product_map():
    """The mandate's explicit mapping, one row per feature, for the README and the API."""
    return {name: spec["products"] for name, spec in FEATURES.items()}


VIDEO_BEATS = (
    ("Hook", "one spoken line on why {t} matters today"),
    ("Core idea", "the one idea everything in {t} hangs on"),
    ("Worked example", "a JEE-level example on {t} solved step by step"),
    ("Trap check", "the mistake most students make with {t}"),
    ("Recap", "one-breath recap of {t} and what to drill next"),
)


def video_lesson(topic, minutes=6, provider=None):
    """MT-7b: video-lesson plan placeholder - the chapter beats an mp4 renderer films.
    One provider call for the hook line; keyless mock returns a deterministic one."""
    p = provider or get_provider()
    beats = [{"chapter": name, "script": ask.format(t=topic)} for name, ask in VIDEO_BEATS]
    hook = p.chat([{"role": "user", "content": "one-line spoken hook for a study video about %s, Hinglish" % topic}])
    return {"topic": topic, "minutes": minutes, "beats": beats, "hook": hook}


# --- tiny JSON store (the keyless backbone) ------------------------------------------

class Store:
    """A JSON file that survives restarts. Mistake diary, SRS cards and exam logs live here."""

    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if not self.path.exists():
            self.path.write_text("{}")

    def read(self):
        t = self.path.read_text() or "{}"
        try:
            return json.loads(t)
        except json.JSONDecodeError:
            # tolerate a torn/corrupt file: parse the first JSON doc, then
            # salvage any appended "key": {card} fragments instead of 500ing
            d = json.JSONDecoder()
            base, i = d.raw_decode(t)
            extra = t[i:].strip()
            pos = 0
            while pos < len(extra):
                q = extra.find('"', pos)
                if q < 0:
                    break
                q2 = extra.find('":', q)
                if q2 < 0:
                    break
                try:
                    key = json.loads(extra[q:q2 + 1])
                    brace = extra.find("{", q2)
                    if brace < 0:
                        break
                    card, j = d.raw_decode(extra, brace)
                    base.setdefault("cards", {})[key] = card
                    pos = j
                    while pos < len(extra) and extra[pos] in " }\n\r,":
                        pos += 1
                except Exception:
                    break
            return base

    def write(self, data):
        tmp = self.path.with_suffix(self.path.suffix + ".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1))
        tmp.replace(self.path)


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


# --- spaced repetition (SM-2 lite, fully keyless) ------------------------------------

SRS_RATINGS = {"again": 0, "hard": 1, "good": 2, "easy": 3}


class SRS:
    """SM-2 style scheduler over the store. A card is (topic, question) with ease/interval."""

    def __init__(self, store):
        self.store = store
        if "cards" not in self.store.read():
            self.store.write({"cards": {}})

    def add(self, topic, question, answer):
        cards = self.store.read()["cards"]
        key = "%s::%s" % (topic, question)
        cards[key] = {"topic": topic, "question": question, "answer": answer,
                      "ease": 2.5, "interval_days": 0, "reps": 0,
                      "due": _now(), "history": []}
        self.store.write({"cards": cards})
        return key

    def due(self, now=None):
        now = now or _now()
        cards = self.store.read()["cards"]
        return [k for k, c in cards.items() if c["due"] <= now]

    def due_of(self, keys, now=None):
        """Due count for EXACTLY these cards (0300 fire): the deck card on the
        desk must never show a store-wide count beside its own deck size, so
        deck-build reports only the cards the build just added."""
        now = now or _now()
        cards = self.store.read()["cards"]
        return [k for k in keys if k in cards and cards[k].get("due", "") <= now]

    def all_cards(self):
        return self.store.read()["cards"]

    def schedule(self, key, rating):
        """rating: again|hard|good|easy. Returns the card's new due time."""
        if rating not in SRS_RATINGS:
            raise ValueError("rating must be one of %s" % sorted(SRS_RATINGS))
        import datetime as dt
        data = self.store.read()
        card = data["cards"][key]
        q = SRS_RATINGS[rating]
        if q < 2:
            card["interval_days"] = 0 if q == 0 else max(1, int(card["interval_days"] * 0.6))
            card["ease"] = max(1.3, card["ease"] - 0.2)
        else:
            card["reps"] += 1
            if card["reps"] == 1:
                card["interval_days"] = 1
            elif card["reps"] == 2:
                card["interval_days"] = 6
            else:
                card["interval_days"] = round(card["interval_days"] * card["ease"])
            if q == 3:
                card["ease"] = round(card["ease"] + 0.1, 2)
        card["history"].append({"at": _now(), "rating": rating})
        card["due"] = (dt.datetime.now(timezone.utc) + dt.timedelta(days=card["interval_days"])).isoformat(timespec="seconds")
        self.store.write(data)
        return card["due"]


# --- mistake diary (keyless) ---------------------------------------------------------

class MistakeDiary:
    def __init__(self, store):
        self.store = store
        if "mistakes" not in self.store.read():
            self.store.write({"mistakes": []})

    def add(self, topic, question, my_answer, correct_answer, note=""):
        data = self.store.read()
        row = {"ts": _now(), "topic": topic, "question": question,
               "my": my_answer, "correct": correct_answer, "note": note}
        data["mistakes"].append(row)
        self.store.write(data)
        return len(data["mistakes"])

    def entries(self, topic=None):
        rows = self.store.read()["mistakes"]
        return rows if topic is None else [r for r in rows if r["topic"] == topic]

    def recent(self, n=10):
        """Newest diary entries first, capped at n, for the to-deck list."""
        rows = self.store.read()["mistakes"]
        return list(reversed(rows[-n:]))

    def analyze(self, provider=None):
        """Keyless counts by topic; a 105b narrative is added when a provider is given."""
        rows = self.entries()
        by_topic = {}
        for r in rows:
            by_topic[r["topic"]] = by_topic.get(r["topic"], 0) + 1
        worst = sorted(by_topic.items(), key=lambda kv: -kv[1])
        out = {"total": len(rows), "by_topic": by_topic, "worst": [t for t, _ in worst]}
        if provider is not None and rows:
            reply = provider.chat([{"role": "user", "content":
                                    "Write a kind Hinglish note on these mistakes: %s" % json.dumps(rows[-10:])}])
            out["narrative"] = reply
        return out


# --- confusion pairs (keyless, Dec 28 1240 fire) -------------------------------------

# One honest contrast line per known pair, so the card teaches the difference
# instead of just naming it. Unknown pairs stay note-free: no invented physics.
CONTRAST_NOTES = {
    ("Optics", "Refraction"): "Optics is the umbrella: mirrors, lenses and waves. Refraction is one slice of it, light bending as it changes medium, ruled by Snell's law.",
    ("Kinematics", "Laws of motion"): "Kinematics is the how of motion: position, velocity, graphs. Laws of motion is the why: forces cause it. A body in equilibrium has net force zero, so it keeps whatever motion it already has.",
}


def confusion_pairs(diary, min_shared=1):
    """Topics that keep tripping on the SAME question. When one question was
    missed under two topics, those topics are confused - revision should
    contrast them side by side. Pure store math, no provider."""
    by_q = {}
    for r in diary.entries():
        q = " ".join(str(r.get("question") or "").lower().split())
        if not q:
            continue
        by_q.setdefault(q, set()).add(r["topic"])
    pairs = {}
    for topics in by_q.values():
        ts = sorted(topics)
        for i in range(len(ts)):
            for j in range(i + 1, len(ts)):
                pairs[(ts[i], ts[j])] = pairs.get((ts[i], ts[j]), 0) + 1
    out = []
    for (a, b), n in sorted(pairs.items(), key=lambda kv: (-kv[1], kv[0])):
        if n < min_shared:
            continue
        row = {"topics": [a, b], "shared_questions": n}
        note = CONTRAST_NOTES.get((a, b))
        if note:
            row["contrast"] = note
        out.append(row)
    return {"pairs": out, "total": len(out)}


# --- mistake heat map (creative, keyless) --------------------------------------------

def build_heatmap(diary, srs, overdue_penalty=2.0):
    """Topic risk = mistakes in the diary + overdue SRS cards, so revision goes where it hurts."""
    mistakes = diary.analyze()["by_topic"]
    overdue = {}
    for key in srs.due():
        topic = srs.all_cards()[key]["topic"]
        overdue[topic] = overdue.get(topic, 0) + 1
    topics = sorted(set(mistakes) | set(overdue))
    return {t: round(mistakes.get(t, 0) + overdue_penalty * overdue.get(t, 0), 1) for t in topics}


# --- exam countdown (creative, keyless) ----------------------------------------------

def exam_countdown(store, target_date, exam_name="JEE"):
    data = store.read()
    data.setdefault("targets", {})[exam_name] = {"date": target_date}
    store.write(data)
    try:
        target = datetime.fromisoformat(target_date)
    except ValueError as ex:
        raise ValueError("target_date must be ISO, e.g. 2027-05-23") from ex
    if target.tzinfo is None:
        target = target.replace(tzinfo=timezone.utc)  # a bare date counts as UTC midnight
    now = datetime.now(timezone.utc)
    days = (target - now).days
    out = {"exam": exam_name, "days_left": days}
    if days == 0:
        secs = (target - now).total_seconds()
        out["hours_left"] = max(1, -(-int(secs) // 3600))  # ceil, never 0
    return out


# --- JEE exam mode (keyless runner) --------------------------------------------------

def run_exam(questions, answers, minutes=180, store=None, name="mock-exam"):
    """Time-boxed objective exam. questions: [{id, options, answer_index}], answers: {id: index}."""
    started = time.time()
    score = 0
    detail = []
    for q in questions:
        given = answers.get(q["id"])
        right = given is not None and given == q["answer_index"]
        score += 1 if right else 0
        detail.append({"id": q["id"], "given": given, "right": right})
    result = {"name": name, "score": score, "of": len(questions),
              "seconds_used": round(time.time() - started, 2), "detail": detail}
    if store is not None:
        data = store.read()
        data.setdefault("exams", []).append(result)
        store.write(data)
    return result


# --- Sarvam-backed features (mock now, live on the key) ------------------------------

def eli5(topic, target_lang=None, provider=None):
    """Hinglish ELI5 via 105b; Mayura bridges when the answer should land in another Indic tongue."""
    p = provider or get_provider()
    reply = p.chat([{"role": "user", "content": "eli5 %s in Hinglish, warm teacher tone" % topic}])
    if target_lang:
        reply = p.translate(reply, "en-IN", target_lang)["text"]
    return {"topic": topic, "text": reply}


def explanation_ladder(topic, provider=None):
    """Creative: ELI5 -> ELI15 -> JEE-level, one topic climbed in three steps."""
    p = provider or get_provider()
    steps = {}
    for level, ask in (("eli5", "explain %s like I am 5, Hinglish"),
                       ("eli15", "explain %s like I am 15, Hinglish"),
                       ("jee", "explain %s at full JEE rigour, Hinglish")):
        steps[level] = p.chat([{"role": "user", "content": ask % topic}])
    return {"topic": topic, "ladder": steps}




def free_recall(topic, dump, provider=None):
    """Brain dump (Dec 25 fire): you write everything you remember about a topic;
    the provider drafts the expected key points, and local coverage logic scores
    which of them your dump actually hit. Active recall, keyless in mock."""
    p = provider or get_provider()
    expected = p.chat_json([{"role": "user",
        "content": "a JEE aspirant brain-dumps %s. List 4 key points a full answer must hit, JSON array of short strings" % topic}])
    if isinstance(expected, dict):
        expected = expected.get("points", expected.get("expected_points", []))
    words = set(re.findall(r"[a-z0-9]{4,}", dump.lower()))
    covered, missing = [], []
    for pt in expected:
        if not isinstance(pt, str):
            continue
        pt_words = re.findall(r"[a-z0-9]{4,}", pt.lower())
        hit = bool(pt_words) and sum(w in words for w in pt_words) >= max(1, len(pt_words) - 1)
        (covered if hit else missing).append(pt)
    total = max(1, len(covered) + len(missing))
    return {"topic": topic, "expected_points": [p for p in expected if isinstance(p, str)],
            "covered": covered, "missing": missing,
            "score": round(100 * len(covered) / total)}

def blank_formula(f):
    """Deterministic blank for the drill: hide the longest word-like token once."""
    tokens = re.findall(r"[A-Za-z]+|\d+(?:\.\d+)?", f)
    pick = ""
    for t in tokens:
        if len(t) > len(pick) and not t.isdigit():
            pick = t
    if len(pick) < 2:
        return f, ""
    return f.replace(pick, "____", 1), pick


def formula_drill(topic, provider=None):
    """Formula drill (Dec 25 09:40 fire): the provider lists the exam-important
    formulas for a topic, local logic blanks one token per formula, you recall
    the blanks. Keyless in mock; the same topic drills the same way every time."""
    p = provider or get_provider()
    sheet = p.chat_json([{"role": "user",
        "content": "cheat sheet: the 5 most exam-important formulas for %s, JSON with a formulas array" % topic}])
    raw = sheet.get("formulas", []) if isinstance(sheet, dict) else (sheet if isinstance(sheet, list) else [])
    items = []
    for f in raw:
        if not isinstance(f, str) or len(f) < 3:
            continue
        blanked, answer = blank_formula(f)
        if not answer:
            continue
        items.append({"formula": f, "blanked": blanked, "answer": answer,
                      "hint": "starts with '" + answer[0] + "'"})
    return {"topic": topic, "items": items}


def myth_check(topic, claim, provider=None):
    """Misconception buster (Dec 25 10:00 fire): you state what you believe;
    the provider fact-checks the claim, hands back the correction, and one
    retest item so the fix sticks. Keyless in mock."""
    p = provider or get_provider()
    out = p.chat_json([{"role": "user",
        "content": "fact-check this exam claim about %s: %s. JSON with verdict true/false/partial, why, fix, and a retest item with options and answer_index" % (topic, claim)}])
    body = out if isinstance(out, dict) else {}
    return {"topic": topic, "claim": claim, **body}


def notes_to_quiz(image_bytes, provider=None):
    """Photo of notes -> Document AI reads it -> 105b writes the quiz."""
    p = provider or get_provider()
    parsed = p.parse_document(image_bytes)
    quiz = p.chat_json([{"role": "user",
                         "content": "quiz from these notes, 2 questions, JSON: %s" % parsed["text"]}])
    return {"notes_text": parsed["text"], "quiz": quiz}


def doubt_solver(question, provider=None):
    p = provider or get_provider()
    return p.chat_json([{"role": "user", "content": "step by step solve this doubt: %s" % question}])


def generate_question_bank(topic, n=5, provider=None):
    p = provider or get_provider()
    out = p.chat_json([{"role": "user", "content": "quiz bank on %s with %d questions JSON" % (topic, n)}])
    return out.get("questions", [])


def grade_with_marking_scheme(question, student_answer, max_marks=4, provider=None):
    """Creative: the examiner's eye. Marks split like a real marking scheme.
    A blank answer scores 0 by rule: nothing written has nothing to mark."""
    if not (student_answer or "").strip():
        return {"marks": 0, "notes": "blank answer scores 0"}
    p = provider or get_provider()
    return p.chat_json([{"role": "user",
                         "content": "grade with marking scheme out of %d: %s | answer: %s"
                                    % (max_marks, question, student_answer)}])


def teach_back(topic, transcript_or_text, audio=None, provider=None):
    """Student explains; Saaras hears (if audio), 105b grades coverage and names the gaps."""
    p = provider or get_provider()
    text = transcript_or_text
    if audio is not None:
        text = p.transcribe(audio)["text"]
    grade = p.chat_json([{"role": "user",
                          "content": "grade this teach-back on %s, JSON: %s" % (topic, text)}])
    return {"transcript": text, "grade": grade}


def daily_audio_revision(srs, provider=None):
    """The daily 5-minute revision: due cards -> script -> Bulbul audio."""
    p = provider or get_provider()
    due_keys = srs.due()[:5]
    cards = [srs.all_cards()[k] for k in due_keys]
    lines = _script_lines(cards, p) if cards else ["Aaj kuch due nahi, kal ke liye taiyaar raho."]
    lines = [hinglishify(line) for line in lines]
    audio = p.speak(" ".join(lines))
    return {"lines": lines, "audio": audio, "cards": [c["question"] for c in cards]}


def _script_lines(due_cards, provider):
    reply = provider.chat_json([{"role": "user",
                                 "content": "script for a 5 minute audio revision, JSON: %s"
                                            % json.dumps([c["question"] for c in due_cards])}])
    return reply.get("lines", [])


def audio_flashcards(srs, provider=None):
    """Creative: every card as one TTS prompt for the commute."""
    p = provider or get_provider()
    return [{"key": key, "audio": p.speak("Sawaal: %s" % card["question"])}
            for key, card in srs.all_cards().items()]


def voice_revision(srs, audio, provider=None):
    """Voice in (Saaras), brain checks it against the due card, voice out (Bulbul)."""
    p = provider or get_provider()
    heard = p.transcribe(audio)["text"]
    due_keys = srs.due()[:1]
    card = srs.all_cards()[due_keys[0]] if due_keys else {"question": "mock card", "answer": "mock answer"}
    verdict = p.chat_json([{"role": "user",
                            "content": "did the student answer right? JSON. card: %s | heard: %s"
                                       % (card["question"], heard)}])
    spoken = p.speak(str(verdict))
    return {"heard": heard, "card": card, "verdict": verdict, "spoken": spoken}


def cheat_sheet(topic, notes_text, provider=None):
    p = provider or get_provider()
    return p.chat_json([{"role": "user",
                         "content": "cheat sheet for %s from: %s" % (topic, notes_text[:4000])}])


def panic_mode(diary, srs, minutes=10, provider=None):
    """Creative: the night-before button. Worst topics first, one line each, then out."""
    p = provider or get_provider()
    heat = build_heatmap(diary, srs)
    order = sorted(heat.items(), key=lambda kv: -kv[1])[:3]
    plan = {"minutes": minutes, "topics": [t for t, _ in order], "steps": []}
    for i, (topic, risk) in enumerate(order):
        plan["steps"].append({"n": i + 1, "topic": topic, "risk": risk,
                              "line": "%s pe 3 minute: sabse badi galti dohrao." % topic})
    if not plan["topics"]:
        plan["steps"].append({"n": 1, "topic": "general", "risk": 0,
                              "line": "Kuch urgent nahi: ek chhota recap kar lo."})
    plan["script"] = p.chat_json([{"role": "user",
                                   "content": "script a %d minute panic revision audio, JSON: %s"
                                              % (minutes, json.dumps(plan["topics"]))}])
    return plan


def speed_round(topic, count=12, provider=None):
    """Speed round (Dec 25 10:40 fire): rapid-fire MCQs on one chapter for a
    60-second self-timed drill. The card keeps score and streaks client-side;
    this only supplies the question burst. Keyless in mock."""
    p = provider or get_provider()
    out = p.chat_json([{"role": "user",
        "content": "rapid-fire quiz: %d short mcq questions on %s for a speed drill, JSON questions each with id, question, options, answer_index, why" % (count, topic)}])
    body = out if isinstance(out, dict) else {}
    qs = []
    for q in body.get("questions") or []:
        if not isinstance(q, dict):
            continue
        opts = q.get("options")
        ai = q.get("answer_index")
        if not isinstance(opts, list) or not opts:
            continue
        if not isinstance(ai, int) or ai < 0 or ai >= len(opts):
            continue
        qs.append(q)
    return {"topic": topic, "questions": qs[:count]}


def deck_build(topic, count=10, provider=None, notes_text=None):
    """Deck builder (Dec 25 11:20 fire): one tap turns a chapter into a
    flashcard deck; every card lands in the SRS store so the existing
    review schedule takes over from there. Keyless in mock. Per-card source
    (Dec 28 1220 fire): each card names the note it came from - the provider
    supplies it when it can, else a deterministic note-line fallback when
    chapter notes were given."""
    p = provider or get_provider()
    ask = "flashcard deck: %d study cards on %s, JSON cards each with front, back" % (count, topic)
    if notes_text:
        ask += (". Ground each card in these notes and give every card a "
                "source naming the note line it came from: %s" % (notes_text or "")[:4000])
    out = p.chat_json([{"role": "user", "content": ask}])
    body = out if isinstance(out, dict) else {}
    note_lines = [ln.strip() for ln in (notes_text or "").splitlines()
                  if isinstance(ln, str) and len(ln.strip()) > 20]
    cards = []
    for c in body.get("cards") or []:
        if not isinstance(c, dict):
            continue
        q = c.get("question", c.get("front"))
        a = c.get("answer", c.get("back"))
        if isinstance(q, str) and q and isinstance(a, str) and a:
            card = {"question": q, "answer": a}
            src = c.get("source")
            if isinstance(src, str) and src.strip():
                card["source"] = src.strip()
            elif note_lines:
                card["source"] = "from your notes: " + note_lines[len(cards) % len(note_lines)][:60]
            cards.append(card)
    return {"topic": topic, "cards": cards[:count]}


def due_cards(srs):
    """Review session (Dec 25 11:40 fire): the due flashcards with their
    answers, ready to flip and grade on the desk; grading goes through
    POST /api/sarvam/review into the SM-2 schedule. Keyless in mock."""
    out = []
    all_cards = srs.all_cards()
    for key in srs.due():
        c = all_cards.get(key)
        if not isinstance(c, dict):
            continue
        out.append({"key": key, "topic": str(c.get("topic", "")),
                    "question": str(c.get("question", "")),
                    "answer": str(c.get("answer", ""))})
    return out


def cheat_sheet_build(topic, notes_text="", provider=None):
    """Cheat sheet card (Dec 25 12:00 fire): one page of must-know points
    and formulas for a chapter, built from optional notes; flat bullet+
    formula replies reshape into sections. Keyless in mock."""
    p = provider or get_provider()
    out = p.chat_json([{"role": "user",
                        "content": "cheat sheet for %s from: %s" % (topic, (notes_text or "")[:4000])}])
    body = out if isinstance(out, dict) else {}
    sections = []
    for s in body.get("sections") or []:
        if not isinstance(s, dict):
            continue
        title = s.get("title")
        points = [pt for pt in (s.get("points") or []) if isinstance(pt, str) and pt]
        if isinstance(title, str) and title and points:
            sections.append({"title": title, "points": points})
    if not sections:
        bullets = [b for b in (body.get("bullets") or []) if isinstance(b, str) and b]
        formulas = [f for f in (body.get("formulas") or []) if isinstance(f, str) and f]
        if bullets:
            sections.append({"title": "Must know", "points": bullets})
        if formulas:
            sections.append({"title": "Formulas", "points": formulas})
    return {"topic": topic, "sections": sections}


def session_compose(diary, srs, minutes=45, exam_days_left=None):
    """Tonight's plan from live weakness signals; deterministic and keyless.

    Weakest topic first (heatmap = mistakes + overdue penalty), mode rotation
    recall -> practice -> teach-back, equal time slices with leftover minutes on
    the weakest topic. minutes clamps to >= 3.

    Cram mode: with the exam inside 7 days (exam_days_left 0..6), the plan
    fronts an overdue-recall block on the weakest topic before the rotation.
    """
    minutes = max(3, int(minutes))
    heat = build_heatmap(diary, srs)
    topics = sorted(heat.items(), key=lambda kv: (-kv[1], kv[0]))
    if not topics:
        topics = [('mixed', 1.0)]
    modes = ['recall', 'practice', 'teach-back']
    n = min(3, len(topics))
    per = max(1, minutes // n)
    blocks = []
    for i, (topic, score) in enumerate(topics[:n]):
        blocks.append({'topic': topic, 'mode': modes[i % len(modes)],
                       'minutes': per, 'score': round(float(score), 2)})
    used = sum(b['minutes'] for b in blocks)
    blocks[0]['minutes'] += minutes - used
    out = {'minutes': minutes, 'blocks': blocks,
           'total': sum(b['minutes'] for b in blocks)}
    cram = exam_days_left is not None and 0 <= int(exam_days_left) < 7
    if cram:
        overdue = len(srs.due())
        if overdue >= 1:
            host = blocks[0]
            over_m = min(max(1, minutes // 4), host['minutes'] - 1)
            if over_m >= 1:
                host['minutes'] -= over_m
                blocks.insert(0, {'topic': host['topic'], 'mode': 'recall',
                                  'minutes': over_m, 'overdue': True})
        out['total'] = sum(b['minutes'] for b in blocks)
        out['cram'] = True
        out['days_left'] = int(exam_days_left)
        out['overdue_cards'] = overdue
    return out


def doubt_chain(doubt):
    'Two-step deepening follow-ups for a doubt; deterministic and keyless. A live provider can later author richer steps; the scaffold and shape stay fixed.'
    doubt = (doubt or '').strip()
    if not doubt:
        return {'doubt': '', 'steps': []}
    core = doubt.rstrip('?!. ')
    return {'doubt': doubt, 'steps': [
        {'level': 1, 'question': 'Why does %s hold?' % core,
         'expected': 'the rule or definition behind it'},
        {'level': 2, 'question': 'What breaks if %s were false?' % core,
         'expected': 'a counterexample or limiting case'},
    ]}

def load_balance(topics, minutes=45):
    "Split minutes across topics weighted by weakness x exam proximity; total always equals the budget, remainder to the top topic. Keyless and deterministic."
    rows = []
    for t in topics or []:
        rows.append({'topic': t.get('topic', ''),
                     'exam_days': max(int(t.get('exam_days', 0)), 1),
                     'weakness': max(float(t.get('weakness', 0)), 0.0)})
    for r in rows:
        r['priority'] = r['weakness'] / r['exam_days']
    total_p = sum(r['priority'] for r in rows)
    if total_p <= 0 or not rows or minutes <= 0:
        return {'allocations': [], 'total': max(int(minutes), 0)}
    order = sorted(rows, key=lambda r: r['priority'], reverse=True)
    alloc, used = [], 0
    for r in order:
        m = int(minutes * r['priority'] / total_p)
        alloc.append({'topic': r['topic'], 'minutes': m,
                      'exam_days': r['exam_days'], 'weakness': r['weakness']})
        used += m
    alloc[0]['minutes'] += int(minutes) - used
    return {'allocations': alloc, 'total': int(minutes)}

def run_rate(exam_days, cards_seen, cards_last_week, target_cards):
    'Project whether the SRS pace reaches the target before the exam: required daily rate vs last week actuals, with the shortfall. Keyless and deterministic.'
    exam_days = max(int(exam_days), 0)
    cards_seen, cards_last_week, target_cards = int(cards_seen), int(cards_last_week), int(target_cards)
    remaining = max(target_cards - cards_seen, 0)
    required_daily = -(-remaining // exam_days) if exam_days > 0 else None
    current_daily = cards_last_week / 7.0
    if exam_days <= 0 and remaining > 0:
        return {'required_daily': None, 'current_daily': round(current_daily, 1),
                'verdict': 'behind', 'shortfall': remaining,
                'note': 'exam day reached with cards still unseen'}
    if remaining == 0:
        return {'required_daily': 0, 'current_daily': round(current_daily, 1),
                'verdict': 'on track', 'shortfall': 0, 'note': 'target already met'}
    if required_daily <= current_daily:
        verdict, shortfall = 'on track', 0
    else:
        verdict, shortfall = 'behind', int(round((required_daily - current_daily) * exam_days))
    return {'required_daily': required_daily, 'current_daily': round(current_daily, 1),
            'verdict': verdict, 'shortfall': shortfall,
            'note': 'cards still unseen by exam day' if verdict == 'behind' else 'pace meets the target'}


# --- run rate card (Dec 27): required daily pace vs last week, keyless -----------

def run_rate_card(srs, exam_store=None, target_cards=None):
    """One tap: required daily card rate to reach the target before the exam,
    vs last week actual pace, with the shortfall. Wraps run_rate() with the
    store-derived inputs. Pure store math, no LLM, no keys."""
    cards = srs.all_cards()
    cards_seen = len(cards)
    from datetime import timedelta
    try:
        base = datetime.fromisoformat(_now()) + timedelta(hours=5, minutes=30)
    except ValueError:
        base = datetime.now(timezone.utc)
    week_ago = (base - timedelta(days=7)).date().isoformat()
    cards_last_week = 0
    for c in cards.values():
        for h in c.get("history", []):
            if not isinstance(h, dict) or h.get("rating") not in SRS_RATINGS:
                continue
            at = str(h.get("at") or "")
            if at and at[:10] >= week_ago:
                cards_last_week += 1
    exam_days = 30
    if exam_store is not None:
        try:
            dates = [t.get("date") for t in (exam_store.read().get("targets") or {}).values()
                     if t.get("date")]
            if dates:
                target = min(datetime.fromisoformat(d).replace(tzinfo=timezone.utc) for d in dates)
                exam_days = max((target - datetime.now(timezone.utc)).days, 1)
        except (ValueError, TypeError, AttributeError):
            pass
    target_cards = int(target_cards) if target_cards else 300
    out = run_rate(exam_days, cards_seen, cards_last_week, target_cards)
    out["exam_days"] = exam_days
    out["cards_seen"] = cards_seen
    out["cards_last_week"] = cards_last_week
    out["target_cards"] = target_cards
    return out


# --- revision plan card (Dec 27): the day's minutes, split by weakness x exam ---

def revision_plan(srs, diary, exam_store=None, minutes=None):
    """The day's revision plan: heatmap weakness weighted by exam proximity,
    minus time already spent revising today (~1.5 min per completed review).
    Total always equals the budget, remainder to the top topic. Keyless and
    deterministic."""
    minutes = int(minutes) if minutes else 45
    heatmap = build_heatmap(diary, srs)
    exam_days = 30
    if exam_store is not None:
        try:
            dates = [t.get("date") for t in (exam_store.read().get("targets") or {}).values()
                     if t.get("date")]
            if dates:
                target = min(datetime.fromisoformat(d).replace(tzinfo=timezone.utc) for d in dates)
                exam_days = max((target - datetime.now(timezone.utc)).days, 1)
        except (ValueError, TypeError, AttributeError):
            pass
    today = _now()[:10]
    done = {}
    for c in srs.all_cards().values():
        for h in c.get("history", []):
            if isinstance(h, dict) and str(h.get("at", ""))[:10] == today:
                t = c.get("topic", "Untagged")
                done[t] = done.get(t, 0) + 1
    topics = [{"topic": t, "exam_days": exam_days,
               "weakness": round(max(float(risk) - 1.5 * done.get(t, 0), 0.0), 1)}
              for t, risk in heatmap.items()]
    plan = load_balance(topics, minutes)
    return {"allocations": plan["allocations"], "total": plan["total"], "exam_days": exam_days}

# --- daily quiz mix (Dec 27): one tap, questions weighted by weakness ------------

def quiz_mix(srs, diary, n=10, provider=None):
    """One tap: n questions from the existing question bank, topics weighted
    by weakness (heatmap risk + lapse rate from review history), remainder to
    the weakest topic. Keyless mock provider, deterministic."""
    n = max(1, min(int(n), 25))
    heatmap = build_heatmap(diary, srs)
    acc = {r["topic"]: 1.0 - r["accuracy"] / 100.0 for r in topic_accuracy(srs)["topics"]}
    weakness = {}
    for t in set(heatmap) | set(acc):
        weakness[t] = round(heatmap.get(t, 0.0) + 3.0 * acc.get(t, 0.0), 2)
    rows = sorted(({"topic": t, "weakness": w} for t, w in weakness.items() if w > 0),
                  key=lambda r: -r["weakness"])
    total_w = sum(r["weakness"] for r in rows)
    if total_w <= 0 or not rows:
        return {"questions": [], "by_topic": {}, "total": 0}
    counts, used = {}, 0
    for r in rows:
        k = int(n * r["weakness"] / total_w)
        counts[r["topic"]] = k
        used += k
    counts[rows[0]["topic"]] += n - used
    questions = []
    for topic, k in counts.items():
        if k <= 0:
            continue
        for q in generate_question_bank(topic, k, provider=provider):
            if isinstance(q, dict) and q.get("question"):
                q["topic"] = topic
                questions.append(q)
    questions = questions[:n]
    return {"questions": questions, "by_topic": counts, "total": len(questions)}

# --- mistake replay (Dec 27): replay the cards you actually flunked, keyless -----

def mistake_replay(srs, limit=5):
    """Cards whose review history contains an again lapse, newest lapse first.
    Serves a quick replay: question up front, answer behind a reveal. Cards
    never graded and zero-lapse cards are skipped. Pure store math, no LLM,
    no keys."""
    limit = max(1, min(int(limit), 25))
    rows = []
    for key, c in srs.all_cards().items():
        if not isinstance(c, dict):
            continue
        lapsed_at, lapses, reviews = None, 0, 0
        for h in c.get("history", []):
            if not isinstance(h, dict) or h.get("rating") not in SRS_RATINGS:
                continue
            reviews += 1
            if h.get("rating") == "again":
                lapses += 1
                at = str(h.get("at") or "")
                if at and (lapsed_at is None or at > lapsed_at):
                    lapsed_at = at
        if reviews == 0 or lapses == 0:
            continue
        rows.append({"key": key, "topic": str(c.get("topic") or "Untagged"),
                     "question": str(c.get("question", "")),
                     "answer": str(c.get("answer", "")), "lapsed_at": lapsed_at,
                     "lapses": lapses, "reviews": reviews})
    rows.sort(key=lambda r: (r["lapsed_at"] or "", r["lapses"]), reverse=True)
    return {"cards": rows[:limit], "total": len(rows),
            "last_lapse": rows[0]["lapsed_at"] if rows else None}


# --- deck stats (Dec 27): SRS health at a glance, fully keyless ----------------------

def srs_stats(srs, now=None):
    """Deck health for the desk card. Pure store math, no LLM, no keys."""
    now = now or _now()
    cards = srs.all_cards()
    due = sum(1 for c in cards.values() if c.get("due", "") <= now)
    learned = sum(1 for c in cards.values() if c.get("interval_days", 0) >= 1)
    fresh = sum(1 for c in cards.values() if c.get("reps", 0) == 0)
    grades = [h.get("rating") for c in cards.values() for h in c.get("history", []) if isinstance(h, dict)]
    reviews = len(grades)
    again_rate = round(100.0 * grades.count("again") / reviews) if reviews else 0
    next_due = min((c.get("due", "") for c in cards.values() if c.get("due", "") > now), default=None)
    # 1130 fire (queue row 76): cards due TODAY, not yet due. due counts the
    # past (due <= now); due_today counts due > now landing later the same
    # IST day, parsed like study_streak does (+5:30). Malformed due strings
    # are skipped, never invented.
    from datetime import timedelta
    try:
        ist_today = (datetime.fromisoformat(now) + timedelta(hours=5, minutes=30)).date()
    except ValueError:
        ist_today = None
    due_today = 0
    if ist_today is not None:
        for c in cards.values():
            d = c.get("due", "")
            if d <= now:
                continue
            try:
                if (datetime.fromisoformat(d) + timedelta(hours=5, minutes=30)).date() == ist_today:
                    due_today += 1
            except ValueError:
                continue
    return {"total": len(cards), "due": due, "learned": learned, "fresh": fresh,
            "reviews": reviews, "again_rate": again_rate, "next_due": next_due,
            "due_today": due_today}


# --- study streak (Dec 27): consecutive graded days from review history, keyless ----

def study_streak(srs, now=None):
    """A day counts as active when at least one SRS card was graded that day
    (IST calendar days). Pure store math, no LLM, no keys. Streak mercy
    (Dec 28): every 7 active days in the running chain earns one freeze and
    each freeze bridges exactly one missed day, so a single skipped day does
    not zero the streak. A bridged day is not counted as an active day."""
    from datetime import timedelta
    now = now or _now()
    try:
        base = datetime.fromisoformat(now) + timedelta(hours=5, minutes=30)
    except ValueError:
        base = datetime.now(timezone.utc)
    today = base.date()
    days = set()
    for c in srs.all_cards().values():
        for h in c.get("history", []):
            if isinstance(h, dict) and h.get("at"):
                try:
                    days.add((datetime.fromisoformat(h["at"]) + timedelta(hours=5, minutes=30)).date())
                except ValueError:
                    pass
    blocks = []
    for day in sorted(days):
        if blocks and (day - blocks[-1][1]).days == 1:
            blocks[-1][1] = day
        else:
            blocks.append([day, day])
    best = max(((e - s).days + 1) for s, e in blocks) if blocks else 0
    current = 0
    bridges = 0
    freezes_earned = 0
    freezes_left = 0
    if blocks and blocks[-1][1] in (today, today - timedelta(days=1)):
        chain_start, chain_end = blocks[-1]
        current = (chain_end - chain_start).days + 1
        i = len(blocks) - 2
        while i >= 0:
            span = current + bridges
            freezes_left = max(0, span // 7 - bridges)
            gap = (chain_start - blocks[i][1]).days
            if gap == 2 and freezes_left > 0:
                bridges += 1
                current += (blocks[i][1] - blocks[i][0]).days + 1
                chain_start = blocks[i][0]
                i -= 1
            else:
                break
        span = current + bridges
        freezes_earned = span // 7
        freezes_left = max(0, freezes_earned - bridges)
    last = max(days).isoformat() if days else None
    span_total = current + bridges
    next_freeze_in = 7 - (span_total % 7) if span_total % 7 else 7
    return {"current": current, "best": max(best, current), "active_days": len(days),
            "last_active": last, "today_active": today in days,
            "freezes_earned": freezes_earned, "freezes_left": freezes_left,
            "freezes_used": bridges, "next_freeze_in": next_freeze_in}



def study_streak_grid(srs, now=None, days=28):
    """One cell per day for the last `days` days (oldest first, IST calendar
    days): active when at least one SRS card was graded that day. Pure store
    math, no LLM, no keys. Companion to study_streak for the card grid."""
    from datetime import timedelta
    now = now or _now()
    try:
        base = datetime.fromisoformat(now) + timedelta(hours=5, minutes=30)
    except ValueError:
        base = datetime.now(timezone.utc)
    today = base.date()
    graded = set()
    counts = {}
    for c in srs.all_cards().values():
        for h in c.get("history", []):
            if isinstance(h, dict) and h.get("at"):
                try:
                    d = (datetime.fromisoformat(h["at"]) + timedelta(hours=5, minutes=30)).date()
                    graded.add(d)
                    counts[d] = counts.get(d, 0) + 1
                except ValueError:
                    pass
    cells = []
    for i in range(days - 1, -1, -1):
        d = today - timedelta(days=i)
        cells.append({"date": d.isoformat(), "active": d in graded, "count": counts.get(d, 0)})
    return {"days": days, "cells": cells, "active_cells": sum(1 for c in cells if c["active"])}


# --- due-load forecast (Dec 27): cards landing due over the next 7 days, keyless ----

def due_forecast(srs, now=None, days=7):
    """How many cards come due on each of the next `days` days (IST calendar
    days). Overdue cards fold into day 0. Pure store math, no LLM, no keys."""
    from datetime import timedelta
    now = now or _now()
    try:
        base = datetime.fromisoformat(now) + timedelta(hours=5, minutes=30)
    except ValueError:
        base = datetime.now(timezone.utc)
    today = base.date()
    buckets = {i: 0 for i in range(days)}
    for c in srs.all_cards().values():
        due = c.get("due", "")
        if not due:
            continue
        try:
            dd = (datetime.fromisoformat(due) + timedelta(hours=5, minutes=30)).date()
        except ValueError:
            continue
        idx = (dd - today).days
        idx = 0 if idx < 0 else idx
        if idx < days:
            buckets[idx] += 1
    return {"days": [(today + timedelta(days=i)).isoformat() for i in range(days)],
            "counts": [buckets[i] for i in range(days)],
            "total": sum(buckets.values())}


# --- mistakes to deck (Dec 27): turn a logged mistake into an SRS card, keyless ----

def convert_mistake(srs, topic, question, correct_answer):
    """Turn a logged mistake into an SRS card (answer = the correct answer).
    Duplicate-safe on the card key. Pure store math, no LLM, no keys."""
    key = "%s::%s" % (topic, question)
    if key in srs.all_cards():
        return {"added": False, "key": key}
    srs.add(topic, question, correct_answer)
    return {"added": True, "key": key}


# --- topic accuracy (Dec 27): per-topic recall rate from review history, keyless ----

def topic_accuracy(srs):
    """Per-topic recall rate from SRS review history. hard/good/easy count as
    recalled, again counts as a lapse. Topics with zero reviews are skipped;
    weakest topic first. Pure store math, no LLM, no keys."""
    rows = {}
    for c in srs.all_cards().values():
        topic = c.get("topic") or "Untagged"
        for h in c.get("history", []):
            if not isinstance(h, dict):
                continue
            r = h.get("rating")
            if r not in SRS_RATINGS:
                continue
            row = rows.setdefault(topic, {"topic": topic, "reviews": 0, "recalled": 0})
            row["reviews"] += 1
            if r != "again":
                row["recalled"] += 1
    out = []
    for row in rows.values():
        row["accuracy"] = round(100.0 * row["recalled"] / row["reviews"])
        out.append(row)
    out.sort(key=lambda r: (r["accuracy"], -r["reviews"]))
    return {"topics": out, "reviews": sum(r["reviews"] for r in out)}


# --- trouble cards (Dec 27): leech detection from review history, keyless ----

def trouble_cards(srs, limit=5):
    """Cards with the most again lapses, worst first. Cards never graded and
    zero-lapse cards are skipped. Pure store math, no LLM, no keys."""
    rows = []
    for key, c in srs.all_cards().items():
        if not isinstance(c, dict):
            continue
        lapses = 0
        reviews = 0
        for h in c.get("history", []):
            if not isinstance(h, dict):
                continue
            if h.get("rating") not in SRS_RATINGS:
                continue
            reviews += 1
            if h.get("rating") == "again":
                lapses += 1
        if reviews == 0 or lapses == 0:
            continue
        rows.append({"key": key, "topic": str(c.get("topic") or "Untagged"),
                     "question": str(c.get("question", "")), "lapses": lapses,
                     "reviews": reviews})
    rows.sort(key=lambda r: (-r["lapses"], -r["reviews"]))
    return {"cards": rows[:limit], "lapses": sum(r["lapses"] for r in rows)}


# --- retention trend (Dec 27): per-day recall rate, last 7 IST days, keyless ----

def retention_trend(srs, now=None, days=7):
    """Per-IST-day recall rate over the last `days` days from card history.
    hard/good/easy count as recalled, again as a lapse; days with no gradings
    come back with reviews 0. Oldest day first. Pure store math, no LLM, no keys."""
    from datetime import timedelta
    now = now or _now()
    try:
        base = datetime.fromisoformat(now) + timedelta(hours=5, minutes=30)
    except ValueError:
        base = datetime.now(timezone.utc)
    today = base.date()
    buckets = {}
    for i in range(days):
        buckets[today - timedelta(days=days - 1 - i)] = {"reviews": 0, "recalled": 0}
    for c in srs.all_cards().values():
        for h in c.get("history", []):
            if not isinstance(h, dict) or h.get("rating") not in SRS_RATINGS:
                continue
            try:
                hd = (datetime.fromisoformat(h["at"]) + timedelta(hours=5, minutes=30)).date()
            except (ValueError, TypeError):
                continue
            b = buckets.get(hd)
            if b is None:
                continue
            b["reviews"] += 1
            if h["rating"] != "again":
                b["recalled"] += 1
    out = []
    for day, b in sorted(buckets.items()):
        out.append({"date": day.isoformat(), "reviews": b["reviews"],
                    "recalled": b["recalled"],
                    "accuracy": round(100.0 * b["recalled"] / b["reviews"]) if b["reviews"] else None})
    return {"days": out, "reviews": sum(b["reviews"] for b in buckets.values())}


# --- drill queue (Dec 27): weakest-topic practice set, keyless ----

def drill_queue(srs, topic=None, limit=5, overdue_first=False):
    """A small practice set for the weakest topic (or the one named). Weakest =
    the lowest-recall topic from card history; with no gradings anywhere it
    falls back to the topic with the most cards. Cards ordered most again-lapses
    first, then earliest due. With overdue_first (cram mode, exam inside 7 days)
    overdue cards come before future-due ones, each group still lapses-first.
    Pure store math, no LLM, no keys."""
    def lapses(c):
        return sum(1 for h in c.get("history", [])
                   if isinstance(h, dict) and h.get("rating") == "again")
    if topic is None:
        acc = topic_accuracy(srs)
        cands = [t for t in acc["topics"] if t["reviews"] > 0]
        if cands:
            topic = cands[0]["topic"]
        else:
            counts = {}
            for c in srs.all_cards().values():
                t = c.get("topic") or "Untagged"
                counts[t] = counts.get(t, 0) + 1
            if not counts:
                return {"topic": "", "cards": [], "total": 0}
            topic = max(counts, key=counts.get)
    pool = [(k, c) for k, c in srs.all_cards().items()
            if (c.get("topic") or "Untagged") == topic]
    if overdue_first:
        from datetime import datetime, timezone
        # overdue = due at or before now, same UTC-ISO strings the SRS stores
        now_utc = datetime.now(timezone.utc).isoformat(timespec="seconds")
        def is_overdue(c):
            d = c.get("due")
            return bool(d) and str(d) <= now_utc
        over = [kc for kc in pool if is_overdue(kc[1])]
        rest = [kc for kc in pool if not is_overdue(kc[1])]
        over.sort(key=lambda kc: (-lapses(kc[1]), kc[1].get("due", "")))
        rest.sort(key=lambda kc: (-lapses(kc[1]), kc[1].get("due", "")))
        pool = over + rest
    else:
        pool.sort(key=lambda kc: (-lapses(kc[1]), kc[1].get("due", "")))
    cards = [{"id": k, "topic": c.get("topic", ""), "question": c.get("question", ""),
              "answer": c.get("answer", "")} for k, c in pool[:limit]]
    return {"topic": topic, "cards": cards, "total": len(pool),
            **({"cram": True} if overdue_first else {})}


# --- mastery mix (Dec 27): cards by SRS stage, keyless ---------------------------------

def mastery_mix(srs):
    """Deck shape by stage: new (never graded), learning (graded, interval < 1
    day), young (1 to 20 days), mature (21+ days). Pure store math, no LLM,
    no keys."""
    stages = {"new": 0, "learning": 0, "young": 0, "mature": 0}
    for c in srs.all_cards().values():
        if c.get("reps", 0) == 0:
            stages["new"] += 1
        elif c.get("interval_days", 0) < 1:
            stages["learning"] += 1
        elif c.get("interval_days", 0) < 21:
            stages["young"] += 1
        else:
            stages["mature"] += 1
    return {"stages": stages, "total": len(srs.all_cards())}


# --- next up (Dec 27): the next cards to review, due first, keyless -------------------

def next_up(srs, limit=5):
    """The next cards to review: soonest due first, overdue flagged. Cards
    without a due date are skipped. Pure store math, no LLM, no keys."""
    limit = max(1, min(int(limit), 20))
    from datetime import datetime, timedelta
    now = _now()
    try:
        now_dt = datetime.fromisoformat(now) + timedelta(hours=5, minutes=30)
    except (ValueError, TypeError):
        now_dt = None
    rows = []
    for k, c in srs.all_cards().items():
        due = c.get("due", "")
        if not due:
            continue
        sort_key = due
        overdue = False
        try:
            dd = datetime.fromisoformat(due) + timedelta(hours=5, minutes=30)
            sort_key = dd.isoformat()
            overdue = bool(now_dt and dd < now_dt)
        except (ValueError, TypeError):
            pass
        rows.append((sort_key, k, c, due, overdue))
    rows.sort(key=lambda r: (r[0], r[1]))
    cards = [{"id": k, "topic": c.get("topic", ""), "question": c.get("question", ""),
              "due": due, "overdue": overdue} for _, k, c, due, overdue in rows[:limit]]
    return {"cards": cards, "total": len(rows)}



# --- weekly digest (Dec 27): Sunday self-review composed from verified cards, keyless ----

def weekly_digest(srs, now=None):
    """One Sunday-style digest composed ONLY from the same functions the desk
    cards already show (retention_trend, study_streak, topic_accuracy) so no
    number can contradict its source card. Pure store math, no LLM, no keys."""
    from datetime import timedelta
    now = now or _now()
    try:
        base = datetime.fromisoformat(now) + timedelta(hours=5, minutes=30)
    except ValueError:
        base = datetime.now(timezone.utc)
    trend = retention_trend(srs, now=now, days=14)
    days = trend["days"]
    prev_w, this_w = days[:7], days[7:]

    def agg(rows):
        rev = sum(r["reviews"] for r in rows)
        rec = sum(r["recalled"] for r in rows)
        return {"reviews": rev, "recalled": rec,
                "accuracy": round(100.0 * rec / rev) if rev else None,
                "active_days": sum(1 for r in rows if r["reviews"] > 0)}

    tw, pw = agg(this_w), agg(prev_w)
    delta = None
    if tw["accuracy"] is not None and pw["accuracy"] is not None:
        delta = tw["accuracy"] - pw["accuracy"]
    streak = study_streak(srs, now=now)
    topics = topic_accuracy(srs)["topics"]
    weakest = topics[0] if topics else None
    best = topics[-1] if len(topics) > 1 else None
    return {"week_start": this_w[0]["date"], "week_end": this_w[-1]["date"],
            "this_week": tw, "prev_week": pw, "delta_accuracy": delta,
            "streak": streak, "weakest": weakest, "best": best}



# --- mistake types (Dec 27): deterministic error lens on the diary, keyless ----

def classify_mistakes(diary):
    """Sort each mistake-diary entry into an error type using ONLY string math
    on the stored my/correct answers: blank (no answer given), sign (numeric
    magnitude equal, sign differs), slip (same digits reordered or same text
    modulo spacing/case), else concept gap. Residual only - nothing guessed.
    Pure store math, no LLM, no keys."""
    def digits(s):
        return sorted(ch for ch in (s or "") if ch.isdigit())

    def norm(s):
        return "".join(ch for ch in (s or "").strip().lower() if ch.isalnum())

    def signflip(w, c):
        def num(x):
            t = (x or "").strip().replace(",", "")
            neg = t.startswith("-")
            if neg:
                t = t[1:]
            try:
                return (abs(float(t)), neg)
            except ValueError:
                return None
        a, b = num(w), num(c)
        return a is not None and b is not None and abs(a[0] - b[0]) < 1e-9 and a[1] != b[1]

    buckets = {"blank": 0, "sign": 0, "slip": 0, "concept": 0}
    rows = []
    for r in diary.entries():
        w = (r.get("my") or "").strip()
        c = (r.get("correct") or "").strip()
        if not w:
            kind = "blank"
        elif signflip(w, c):
            kind = "sign"
        elif digits(w) == digits(c) and digits(w):
            kind = "slip"
        elif norm(w) == norm(c):
            kind = "slip"
        else:
            kind = "concept"
        buckets[kind] += 1
        rows.append({"ts": r.get("ts"), "topic": r.get("topic", ""),
                     "question": r.get("question", ""), "kind": kind})
    total = len(rows)
    biggest = max(buckets, key=lambda k: buckets[k]) if total else None
    return {"total": total, "buckets": buckets, "biggest": biggest,
            "rows": rows[-10:][::-1]}


# --- study plan card (Dec 27): 7-day due + catch-up spread, keyless -------------

def study_plan(srs, exam_store=None, target_cards=None):
    """One-tap 7-day plan: cards due each day (due_forecast) plus an even
    catch-up share of the run-rate shortfall, so the total workload per day is
    known. Catch-up is a suggested spread, never counted as due load. Composes
    two already-verified keyless parts; pure store math, no LLM, no keys."""
    rr = run_rate_card(srs, exam_store=exam_store, target_cards=target_cards)
    fc = due_forecast(srs, days=7)
    catchup = [0] * 7
    shortfall = int(rr.get("shortfall") or 0)
    if shortfall > 0:
        share = -(-shortfall // 7)
        left = shortfall
        for i in range(7):
            take = min(share, left)
            catchup[i] = take
            left -= take
            if left <= 0:
                break
    totals = [fc["counts"][i] + catchup[i] for i in range(7)]
    return {"days": fc["days"], "due": fc["counts"], "catchup": catchup,
            "total": totals, "required_daily": rr.get("required_daily"),
            "current_daily": rr.get("current_daily"), "verdict": rr.get("verdict"),
            "shortfall": shortfall, "note": rr.get("note")}


# --- start here card (Dec 27): one deterministic next action, keyless ------------

def session_start(srs, exam_store=None, target_cards=None):
    """The one next action for a session start, from store signals only:
    due cards outrank drilling, drilling outranks streak-keeping, an empty
    deck says add. Composes four already-verified keyless parts; pure store
    math, no LLM, no keys."""
    fc = due_forecast(srs, days=1)
    st = study_streak(srs)
    rt = retention_trend(srs, days=7)
    reviews_recent = int(rt.get("reviews") or 0)
    recalled = sum(d.get("recalled", 0) for d in rt.get("days", []))
    retention_recent = round(100.0 * recalled / reviews_recent) if reviews_recent else None
    ta = topic_accuracy(srs)
    topics = [t for t in ta.get("topics", []) if t.get("reviews", 0) > 0]
    weakest = topics[0]["topic"] if topics else None
    weakest_accuracy = topics[0]["accuracy"] if topics else None
    due_now = int(fc["counts"][0])
    if not srs.all_cards():
        first_action = "Add a card to grow the deck"
    elif due_now > 0:
        first_action = "Clear %d due card%s" % (due_now, "" if due_now == 1 else "s")
    elif weakest:
        first_action = "Review %s, your weakest topic at %d%%" % (weakest, weakest_accuracy)
    elif not st.get("today_active"):
        first_action = "Grade any card to keep the streak"
    else:
        first_action = "Deck is clear for now"
    note = "streak %d day%s (best %d), last active %s" % (
        st.get("current", 0), "" if st.get("current", 0) == 1 else "s",
        st.get("best", 0), st.get("last_active") or "never")
    return {"due_now": due_now, "streak_current": st.get("current", 0),
            "streak_best": st.get("best", 0), "today_active": st.get("today_active", False),
            "last_active": st.get("last_active"), "retention_recent": retention_recent,
            "reviews_recent": reviews_recent, "weakest": weakest,
            "weakest_accuracy": weakest_accuracy, "first_action": first_action, "note": note}


# --- deck readiness card (Dec 27): deck strength from SRS intervals, keyless ------

def readiness(srs):
    """How strong the deck is, straight from SM-2 interval state: fledgling
    (interval 0, new or just lapsed), settling (1-6 days), solid (7-29),
    locked-in (30+), a weighted readiness percent and a level label. Pure
    store math, no LLM, no keys."""
    buckets = {"fledgling": 0, "settling": 0, "solid": 0, "locked_in": 0}
    total = 0
    intervals = []
    for c in srs.all_cards().values():
        if not isinstance(c, dict):
            continue
        iv = c.get("interval_days", 0)
        try:
            iv = int(iv)
        except (ValueError, TypeError):
            iv = 0
        total += 1
        intervals.append(iv)
        if iv <= 0:
            buckets["fledgling"] += 1
        elif iv < 7:
            buckets["settling"] += 1
        elif iv < 30:
            buckets["solid"] += 1
        else:
            buckets["locked_in"] += 1
    if total:
        pct = round(100.0 * (buckets["settling"] * 0.25 + buckets["solid"] * 0.60
                             + buckets["locked_in"]) / total)
    else:
        pct = 0
    if pct < 25:
        level = "Just started"
    elif pct < 60:
        level = "Taking shape"
    elif pct < 90:
        level = "Getting solid"
    else:
        level = "Exam ready"
    avg = round(sum(intervals) / total, 1) if total else 0.0
    out = {"total": total, "readiness_pct": pct, "level": level, "avg_interval": avg}
    out.update(buckets)
    return out


def export_info(srs):
    """Deck backup info for the export card: exactly what a download would
    contain, computed fresh per request from the raw store. Pure store math,
    no LLM, no keys."""
    data = srs.store.read()
    cards = data.get("cards", {}) if isinstance(data, dict) else {}
    total = 0
    reviews = 0
    topics = set()
    for c in cards.values():
        if not isinstance(c, dict):
            continue
        total += 1
        topics.add(str(c.get("topic", "")))
        hist = c.get("history")
        if isinstance(hist, list):
            reviews += len(hist)
    blob = json.dumps(data, ensure_ascii=False, indent=1)
    return {"version": 1, "total": total, "reviews": reviews,
            "topics": len(topics), "bytes": len(blob.encode("utf-8"))}


def grade_mix(srs):
    """How every grading in the store felt: again/hard/good/easy counts across
    all card history, plus the again-rate. Pure store math, no LLM, no keys."""
    counts = {"again": 0, "hard": 0, "good": 0, "easy": 0}
    for c in srs.all_cards().values():
        if not isinstance(c, dict):
            continue
        for h in c.get("history", []):
            if not isinstance(h, dict):
                continue
            r = h.get("rating")
            if r in counts:
                counts[r] += 1
    total = sum(counts.values())
    again_rate = round(100.0 * counts["again"] / total) if total else 0
    return {"counts": counts, "reviews": total, "again_rate": again_rate}


def import_cards(srs, payload):
    """Merge a deck-export backup back into the store, merge-only: absent keys
    are added (progress fields and sanitized history preserved), existing keys
    are kept untouched, nothing is ever deleted or overwritten. Raises
    ValueError on any malformed payload; nothing is written unless a card was
    added. Pure store math, no LLM, no keys."""
    if not isinstance(payload, dict):
        raise ValueError("payload must be an object")
    version = payload.get("version")
    if version is not None and version != 1:
        raise ValueError("unsupported backup version %r (need version 1)" % (version,))
    if not isinstance(payload.get("cards"), dict):
        raise ValueError("not a meadow-tutor backup payload (need a cards object)")
    data = srs.store.read()
    cards = data.get("cards", {})
    if not isinstance(cards, dict):
        raise ValueError("store cards are not an object")
    added = 0
    skipped = 0
    for key, card in payload["cards"].items():
        if not isinstance(card, dict):
            raise ValueError("card %r is not an object" % (key,))
        topic = card.get("topic")
        question = card.get("question")
        answer = card.get("answer")
        if not (isinstance(topic, str) and topic and isinstance(question, str) and question
                and isinstance(answer, str)):
            raise ValueError("card %r is missing topic, question or answer" % (key,))
        if key in cards:
            skipped += 1
            continue

        def _num(v, default, floor=0.0):
            if isinstance(v, bool) or not isinstance(v, (int, float)) or v < floor:
                return default
            return v

        history = []
        raw_hist = card.get("history")
        if isinstance(raw_hist, list):
            for h in raw_hist:
                if isinstance(h, dict) and h.get("rating") in SRS_RATINGS and isinstance(h.get("at"), str):
                    history.append({"rating": h["rating"], "at": h["at"]})
        cards[key] = {
            "topic": topic, "question": question, "answer": answer,
            "ease": _num(card.get("ease"), 2.5),
            "interval_days": _num(card.get("interval_days"), 0),
            "reps": int(_num(card.get("reps"), 0)),
            "due": card["due"] if isinstance(card.get("due"), str) and card.get("due") else _now(),
            "history": history,
        }
        added += 1
    if added:
        data["cards"] = cards
        srs.store.write(data)
    return {"added": added, "skipped": skipped, "total": len(srs.all_cards())}


def deck_cards(srs, topic=None, q=None, limit=50):
    """Read-only browse of the deck: topic, question, due, interval, reps and
    lapse count per card plus a one-line note preview (the card's source
    note, capped at 80 chars). The answer text is never returned. Optional topic
    filter and question search, deterministic due-then-topic sort, row cap."""
    limit = max(1, min(int(limit), 50))
    topic = (topic or "").strip()
    needle = (q or "").strip().lower()
    cards = srs.all_cards()
    rows = []
    for key, c in cards.items():
        if not isinstance(c, dict):
            continue
        if topic and c.get("topic") != topic:
            continue
        question = c.get("question") or ""
        if needle and needle not in question.lower():
            continue
        lapses = sum(1 for h in c.get("history", [])
                     if isinstance(h, dict) and h.get("rating") == "again")
        note = str(c.get("source") or "")
        rows.append({"key": key, "topic": c.get("topic"), "question": question,
                     "note": note[:80],
                     "due": c.get("due"), "interval_days": c.get("interval_days"),
                     "reps": c.get("reps"), "lapses": lapses})
    rows.sort(key=lambda r: (str(r["due"]), str(r["topic"]), str(r["question"])))
    topics = sorted({c.get("topic") for c in cards.values()
                     if isinstance(c, dict) and c.get("topic")})
    return {"cards": rows[:limit], "total": len(rows),
            "showing": min(len(rows), limit), "topics": topics}


def card_history(srs, key):
    """Per-card timeline: every grading of one card, oldest first, with the
    time and the rating it got. The answer text is never returned. Interval
    deltas are not recorded by the scheduler, so rows carry at+rating only.
    Unknown keys raise KeyError; entries capped at the newest 50."""
    if not isinstance(key, str) or not key:
        raise ValueError("key required")
    cards = srs.all_cards()
    if key not in cards:
        raise KeyError(key)
    c = cards[key]
    entries = []
    for h in c.get("history", []):
        if isinstance(h, dict):
            entries.append({"at": str(h.get("at") or ""), "rating": str(h.get("rating") or "")})
    entries.sort(key=lambda e: e["at"])
    lapses = sum(1 for e in entries if e["rating"] == "again")
    return {"key": key, "topic": c.get("topic"), "question": c.get("question"),
            "due": c.get("due"), "interval_days": c.get("interval_days"),
            "reps": c.get("reps"), "lapses": lapses,
            "entries": entries[-50:], "total": len(entries)}


def topic_mastery(srs):
    """Per-topic progress: how many of each topic's cards have been graded at
    least once (any history entry; a lapsed card in relearn still counts as
    seen), the average interval across those seen cards, and the lapse count. Cards with no topic are bucketed as untagged so nothing vanishes.
    The answer text is never returned. Sorted mastery first, topic second."""
    cards = srs.all_cards()
    topics = {}
    for c in cards.values():
        if not isinstance(c, dict):
            continue
        t = c.get("topic") or "untagged"
        agg = topics.setdefault(t, {"cards": 0, "seen": 0, "interval_sum": 0.0, "lapses": 0})
        agg["cards"] += 1
        hist = c.get("history") if isinstance(c.get("history"), list) else []
        if hist or c.get("reps", 0) > 0:
            agg["seen"] += 1
            agg["interval_sum"] += c.get("interval_days", 0)
        agg["lapses"] += sum(1 for h in c.get("history", [])
                             if isinstance(h, dict) and h.get("rating") == "again")
    rows = []
    for t, a in topics.items():
        rows.append({"topic": t, "cards": a["cards"], "seen": a["seen"],
                     "mastery_pct": round(100.0 * a["seen"] / a["cards"], 1) if a["cards"] else 0.0,
                     "avg_interval_days": round(a["interval_sum"] / a["seen"], 1) if a["seen"] else 0.0,
                     "lapses": a["lapses"]})
    rows.sort(key=lambda r: (-r["mastery_pct"], r["topic"]))
    return {"topics": rows, "total_cards": sum(r["cards"] for r in rows),
            "total_seen": sum(r["seen"] for r in rows)}



def review_clock(srs, min_bucket=3):
    """When your memory is sharpest: accuracy per 4-hour window of the day
    (IST) across every grading in history. Windows with fewer than
    min_bucket gradings stay unrated so tiny samples cannot win. The answer
    text is never returned; unreadable timestamps are skipped."""
    from datetime import timedelta as _td

    wins = ["%02d-%02d" % (h * 4, h * 4 + 3) for h in range(6)]
    agg = [{"total": 0, "correct": 0} for _ in range(6)]
    for c in srs.all_cards().values():
        if not isinstance(c, dict):
            continue
        hist = c.get("history") if isinstance(c.get("history"), list) else []
        for h in hist:
            if not isinstance(h, dict):
                continue
            try:
                local = datetime.fromisoformat(str(h.get("at") or "")) + _td(hours=5, minutes=30)
            except ValueError:
                continue
            b = (local.hour // 4) % 6
            agg[b]["total"] += 1
            if h.get("rating") != "again":
                agg[b]["correct"] += 1
    rows = []
    for i, a in enumerate(agg):
        acc = round(100.0 * a["correct"] / a["total"], 1) if a["total"] >= min_bucket else None
        rows.append({"window": wins[i], "total": a["total"], "correct": a["correct"], "accuracy": acc})
    rated = [r for r in rows if r["accuracy"] is not None]
    if rated:
        best = min(rated, key=lambda r: (-r["accuracy"], r["window"]))
        verdict = "sharpest window %s (%s%% correct)" % (best["window"], best["accuracy"])
    else:
        best = None
        verdict = "not enough graded history yet"
    return {"buckets": rows, "total": sum(a["total"] for a in agg),
            "best": best["window"] if best else None, "verdict": verdict}


def what_if(srs, key):
    """Preview the next interval for each rating WITHOUT grading anything:
    the card is not touched and the answer text is never returned. The math
    mirrors SRS.schedule exactly (same q mapping, same reps/ease handling)
    so a preview always matches what grading would really do."""
    cards = srs.all_cards()
    if not key:
        raise ValueError("key required")
    card = cards.get(key)
    if not isinstance(card, dict):
        raise KeyError("card not found")
    iv = card.get("interval_days", 0)
    reps = card.get("reps", 0)
    ease = card.get("ease", 2.5)
    previews = {}
    for rating, q in SRS_RATINGS.items():
        if q < 2:
            n_iv = 0 if q == 0 else max(1, int(iv * 0.6))
            n_ease = max(1.3, ease - 0.2)
        else:
            n_reps = reps + 1
            if n_reps == 1:
                n_iv = 1
            elif n_reps == 2:
                n_iv = 6
            else:
                n_iv = round(iv * ease)
            n_ease = round(ease + 0.1, 2) if q == 3 else ease
        previews[rating] = {"interval_days": n_iv, "ease": n_ease, "relearn": q < 2}
    return {"key": key,
            "current": {"interval_days": iv, "ease": ease, "reps": reps},
            "previews": previews}


# --- study-session log (Dec 27): today's sessions vs a daily target, keyless ----------

def session_log(srs, now=None, target=50, days=7, gap_minutes=30):
    """Today's grading sessions, split on quiet gaps, checked against a daily
    target, plus a per-day review count for the last `days` IST days. A new
    session starts when two gradings sit more than `gap_minutes` apart or on
    different days. Pure store math, no LLM, no keys."""
    from datetime import timedelta
    target = max(1, min(int(target), 1000))
    gap_minutes = max(5, min(int(gap_minutes), 240))
    days = max(1, min(int(days), 31))
    now = now or _now()
    try:
        base = datetime.fromisoformat(now) + timedelta(hours=5, minutes=30)
    except ValueError:
        base = datetime.now(timezone.utc)
    today = base.date()
    events = []
    for c in srs.all_cards().values():
        if not isinstance(c, dict):
            continue
        for h in c.get("history", []):
            if not isinstance(h, dict) or h.get("rating") not in SRS_RATINGS:
                continue
            at = str(h.get("at") or "")
            try:
                dt = datetime.fromisoformat(at) + timedelta(hours=5, minutes=30)
            except (ValueError, TypeError):
                continue
            events.append((dt, h.get("rating") != "again"))
    events.sort(key=lambda e: e[0])
    buckets = {}
    for i in range(days):
        buckets[today - timedelta(days=days - 1 - i)] = 0
    for dt, _ok in events:
        if dt.date() in buckets:
            buckets[dt.date()] += 1
    sessions = []
    cur = None
    for dt, ok in events:
        if dt.date() != today:
            continue
        if cur is not None and (dt - cur["_end"]).total_seconds() <= gap_minutes * 60:
            cur["_end"] = dt
            cur["gradings"] += 1
            if ok:
                cur["recalled"] += 1
        else:
            cur = {"_end": dt, "start": dt, "gradings": 1, "recalled": 1 if ok else 0}
            sessions.append(cur)
    out_sessions = []
    for s in sessions:
        start, end = s["start"], s["_end"]
        out_sessions.append({
            "start": start.isoformat(timespec="seconds"),
            "end": end.isoformat(timespec="seconds"),
            "gradings": s["gradings"], "recalled": s["recalled"],
            "minutes": int(round((end - start).total_seconds() / 60.0)),
        })
    reviews_today = sum(s["gradings"] for s in out_sessions)
    pct = min(100, int(round(100.0 * reviews_today / target))) if reviews_today else 0
    return {
        "date": today.isoformat(),
        "target": target,
        "reviews_today": reviews_today,
        "remaining": max(0, target - reviews_today),
        "pct": pct,
        "sessions": out_sessions,
        "days": [{"date": d.isoformat(), "reviews": buckets[d]} for d in sorted(buckets)],
        "reviews_window": sum(buckets.values()),
    }

# --- backlog pace simulator (Dec 27 18:20 fire): day-by-day SRS backlog
# projection at a fixed daily capacity, fully keyless ---------------------

def pace_forecast(srs, days=30, capacity=0, now=None):
    """Projects the review backlog for the next N IST days: each day the
    oldest-due cards come first, up to the daily capacity, and completed
    cards resurface later exactly as schedule(key, "good") would. Pure
    store math, deterministic, no LLM, no keys."""
    from datetime import timedelta
    days = max(1, min(int(days), 90))
    cap = max(1, min(int(capacity), 500)) if int(capacity) > 0 else None
    now = now or _now()
    ist = timezone(timedelta(hours=5, minutes=30))
    try:
        utc_now = datetime.fromisoformat(now)
    except ValueError:
        utc_now = datetime.now(timezone.utc)
    if utc_now.tzinfo is None:
        utc_now = utc_now.replace(tzinfo=timezone.utc)
    today = utc_now.astimezone(ist).date()

    if cap is None:
        hist = 0
        cutoff = utc_now - timedelta(days=14)
        for c in srs.all_cards().values():
            for h in c.get("history", []):
                if isinstance(h, dict) and h.get("at"):
                    try:
                        if datetime.fromisoformat(h["at"]) >= cutoff:
                            hist += 1
                    except ValueError:
                        pass
        cap = max(10, min(300, round(hist / 14.0)))
        cap_default = True
    else:
        cap_default = False

    cards = []
    for c in srs.all_cards().values():
        try:
            due = datetime.fromisoformat(str(c.get("due", "")))
        except ValueError:
            continue
        if due.tzinfo is None:
            due = due.replace(tzinfo=timezone.utc)
        cards.append({"due": due, "interval": max(0, int(c.get("interval_days", 0))),
                      "reps": int(c.get("reps", 0)),
                      "ease": max(1.3, float(c.get("ease", 2.5)))})
    backlog_start = sum(1 for c in cards if c["due"] <= utc_now)

    projections = []
    catch_up = None
    for i in range(days):
        day = today + timedelta(days=i)
        day_end_utc = datetime(day.year, day.month, day.day, 23, 59, 59,
                               tzinfo=ist).astimezone(timezone.utc)
        due_today = sorted((c for c in cards if c["due"] <= day_end_utc),
                           key=lambda c: c["due"])
        done = min(len(due_today), cap)
        for c in due_today[:done]:
            c["reps"] += 1
            if c["reps"] == 1:
                c["interval"] = 1
            elif c["reps"] == 2:
                c["interval"] = 6
            else:
                c["interval"] = max(1, round(c["interval"] * c["ease"]))
            c["due"] = day_end_utc + timedelta(days=c["interval"])
        end_backlog = sum(1 for c in cards if c["due"] <= day_end_utc)
        projections.append({"date": day.isoformat(), "due": len(due_today),
                            "done": done, "backlog": end_backlog})
        if backlog_start > 0 and catch_up is None and end_backlog == 0:
            catch_up = day.isoformat()

    return {"days": days, "capacity": cap, "capacity_default": cap_default,
            "backlog_start": backlog_start, "projections": projections,
            "end_backlog": projections[-1]["backlog"] if projections else 0,
            "catch_up_date": catch_up}

# --- voice answer grading (Dec 27 2026) ---
_VOICE_STOP = {"the", "a", "an", "is", "are", "of", "to", "in", "on", "for", "and",
               "or", "with", "by", "as", "at", "it", "its", "that", "this", "s", "over",
               "into", "be", "was", "were", "from", "which", "what", "how", "why"}


def voice_grade(expected: str, said: str) -> dict:
    """Grade a spoken answer against the expected answer, free and deterministic.

    Score = 0.7 * content-token recall + 0.3 * difflib string similarity,
    both after lowercasing and stripping punctuation. Verdict: good >= 75,
    close >= 45, off below."""
    import re as _re
    from difflib import SequenceMatcher as _SM

    if not isinstance(expected, str) or not isinstance(said, str):
        raise ValueError("expected and said must be strings")
    if not expected.strip() or not said.strip():
        raise ValueError("expected and said must be non-empty")
    expected = expected[:2000]
    said = said[:2000]

    def toks(s: str) -> list:
        return _re.sub(r"[^a-z0-9\s]", " ", s.lower()).split()

    e_all = toks(expected)
    s_all = toks(said)
    e_content = [t for t in e_all if t not in _VOICE_STOP]
    s_content = [t for t in s_all if t not in _VOICE_STOP]
    e_set = set(e_content)
    s_set = set(s_content)
    recall = len(e_set & s_set) / max(1, len(e_set))
    seq = _SM(None, " ".join(e_all), " ".join(s_all)).ratio()
    score = int(round(100 * (0.7 * recall + 0.3 * seq)))
    if score >= 75:
        verdict = "good"
    elif score >= 45:
        verdict = "close"
    else:
        verdict = "off"
    missing = [t for t in e_content if t not in s_set][:8]
    extra = [t for t in s_content if t not in e_set][:8]
    return {"expected": expected, "said": said, "score": score, "verdict": verdict,
            "similarity": round(seq, 3), "missing": missing, "extra": extra}

# --- level & xp (Dec 27): gamified progress from review history, keyless ----
def level_xp(srs):
    """Level and XP earned from the SRS review history. 10 XP per grading
    plus a 5 XP bonus for every grading that was not again. Deterministic
    and keyless: it reads the same history the streak and accuracy cards use."""
    total = 0
    correct = 0
    for c in srs.all_cards().values():
        for h in c.get("history", []):
            if isinstance(h, dict) and h.get("rating"):
                total += 1
                if h.get("rating") != "again":
                    correct += 1
    xp = total * 10 + correct * 5
    level = xp // 100 + 1
    into = xp % 100
    return {"total_reviews": total, "correct": correct, "xp": xp, "level": level,
            "xp_into_level": into, "xp_for_next": 100 - into}


def calibration(records, topic=None):
    """Per-topic confidence calibration from predicted vs actual scores (0-100): mean gap and overconfident / calibrated / underconfident verdict. Pure function, keyless and deterministic."""
    rows = [r for r in records or [] if r.get('topic')]
    if topic is not None:
        rows = [r for r in rows if r['topic'] == topic]
    groups = {}
    for r in rows:
        g = groups.setdefault(r['topic'], {'n': 0, 'gap_sum': 0.0})
        g['n'] += 1
        g['gap_sum'] += float(r.get('predicted', 0)) - float(r.get('actual', 0))
    summary = []
    for t, g in groups.items():
        gap = round(g['gap_sum'] / g['n'], 1)
        verdict = 'overconfident' if gap > 2 else ('underconfident' if gap < -2 else 'calibrated')
        summary.append({'topic': t, 'n': g['n'], 'gap': gap, 'verdict': verdict})
    summary.sort(key=lambda s: s['gap'], reverse=True)
    n_all = sum(s['n'] for s in summary)
    overall = round(sum(s['gap'] * s['n'] for s in summary) / n_all, 1) if n_all else 0.0
    return {'topics': summary, 'overall_gap': overall}

def interleave(items, count):
    """One practice round mixing topics: slot counts proportional to weakness weights, placed round-robin so same-topic items spread apart. Pure function, keyless and deterministic."""
    rows = [{'topic': r.get('topic', ''), 'weight': max(float(r.get('weight', 1)), 0.0)} for r in items or []]
    count = int(count)
    if count <= 0 or not rows:
        return {'slots': [], 'count': 0}
    total_w = sum(r['weight'] for r in rows)
    quotas = {}
    if total_w > 0:
        for r in rows:
            quotas[r['topic']] = quotas.get(r['topic'], 0) + int(count * r['weight'] / total_w)
    else:
        for r in rows:
            quotas[r['topic']] = 0
    rem = count - sum(quotas.values())
    order = sorted(rows, key=lambda r: r['weight'], reverse=True)
    i = 0
    while rem > 0:
        quotas[order[i % len(order)]['topic']] += 1
        rem -= 1
        i += 1
    seq = []
    queue = [[t, quotas[t]] for t in quotas]
    while len(seq) < count and any(q[1] > 0 for q in queue):
        for entry in queue:
            if entry[1] > 0 and len(seq) < count:
                seq.append(entry[0])
                entry[1] -= 1
    return {'slots': [{'topic': t, 'slot': i} for i, t in enumerate(seq)], 'count': count}

# --- exam readiness forecast (Dec 27, keyless) ---------------------------------------

def readiness_forecast(srs, exam_days=30, threshold=0.4, now=None):
    """Per-topic will-I-be-ready-by-exam-day read, straight off SRS state.

    Keyless and deterministic. Two ways a topic quietly goes cold before the
    paper: an overdue backlog that never gets cleared, and cards whose next
    review lands AFTER exam day (the scheduler thinks they are safe, the
    calendar disagrees). Every topic gets a readiness percent plus a risk
    flag; the whole deck gets one number a judge can read in two seconds.
    """
    import datetime as dt
    now = now or _now()
    exam_at = (dt.datetime.now(timezone.utc) + dt.timedelta(days=exam_days)).isoformat(timespec="seconds")
    by_topic = {}
    for c in srs.all_cards().values():
        t = by_topic.setdefault(c["topic"], {"total": 0, "overdue": 0, "unreviewed": 0, "after_exam": 0})
        t["total"] += 1
        if c["due"] <= now:
            t["overdue"] += 1
        if not c.get("reps"):
            t["unreviewed"] += 1
        if c["due"] > exam_at:
            t["after_exam"] += 1
    topics = {}
    for topic, t in by_topic.items():
        total = t["total"] or 1
        backlog_share = t["overdue"] / total
        gap_share = t["after_exam"] / total
        worst = max(backlog_share, gap_share)
        risk = "high" if worst >= threshold else ("medium" if worst > 0 else "low")
        topics[topic] = {"cards": t["total"], "overdue": t["overdue"], "unreviewed": t["unreviewed"],
                         "reviews_after_exam": t["after_exam"],
                         "readiness_pct": round(100 * (1 - backlog_share)), "risk": risk}
    order = {"high": 0, "medium": 1, "low": 2}
    ranked = sorted(topics, key=lambda k: (order[topics[k]["risk"]], topics[k]["readiness_pct"]))
    overall = round(sum(v["readiness_pct"] for v in topics.values()) / len(topics)) if topics else None
    return {"exam_days": exam_days, "exam_date": exam_at, "overall_readiness_pct": overall,
            "topics": {k: topics[k] for k in ranked},
            "at_risk": [k for k in ranked if topics[k]["risk"] != "low"],
            "ready_topics": [k for k in ranked if topics[k]["risk"] == "low"]}


def mock_test_paper(subjects=None, per_subject=3, minutes=45, provider=None):
    """Mock-test lane: one call builds a full mixed paper (per-subject sections),
    the way a real JEE mock sits on the desk. Keyless mock keeps it deterministic."""
    subjects = list(subjects) if subjects else ["physics", "chemistry", "maths"]
    p = provider or get_provider()
    sections = [{"subject": s, "questions": generate_question_bank(s, per_subject, provider=p)}
                for s in subjects]
    # The section label already names the subject, so a question that repeats it
    # ("[physics] Mock question on physics: ...") reads duplicated on the card.
    for sec in sections:
        subj = sec["subject"]
        for q in sec["questions"]:
            if isinstance(q.get("question"), str):
                q["question"] = q["question"].replace(" on %s:" % subj, ":")
    total = sum(len(sec["questions"]) for sec in sections)
    return {"name": "JEE Mock Test", "minutes": minutes, "sections": sections,
            "total_questions": total, "max_marks": total * 4}


def mock_test_postmortem(sections, answers=None, minutes=45, store=None, name="JEE Mock Test", timings=None, elapsed_seconds=None):
    """Grade a submitted mock paper: objective questions mark straight, written
    ones go through the marking scheme; then the post-mortem (per-subject split,
    weakest subject, and where the next drill should go). Logs like run_exam."""
    answers = answers or {}
    detail, per_subject = [], {}
    for sec in sections:
        subj = sec.get("subject", "general")
        scored = possible = 0
        for q in sec.get("questions", []):
            qid = q.get("id")
            given = answers.get(qid)
            if "answer_index" in q:
                right = given is not None and given == q["answer_index"]
                marks = 4 if right else 0
            else:
                grade = grade_with_marking_scheme(q.get("question", ""), given or "", max_marks=4)
                marks = min(float(grade.get("marks", 0) or 0), 4)
                right = marks >= 4
            scored += marks
            possible += 4
            row = {"id": qid, "subject": subj, "given": given, "marks": marks, "right": right,
                     "question": (q.get("question") or "")[:200]}
            if timings and (qid in timings or str(qid) in timings):
                row["seconds"] = round(float(timings.get(qid, timings.get(str(qid)))), 1)
            detail.append(row)
        per_subject[subj] = {"score": scored, "max": possible}
    result = {"name": name, "score": round(sum(v["score"] for v in per_subject.values()), 1),
              "max": sum(v["max"] for v in per_subject.values()), "minutes": minutes, "date": _now(),
              "per_subject": per_subject,
              "weakest_subject": min(per_subject, key=lambda s: per_subject[s]["score"] / max(per_subject[s]["max"], 1)),
              "drill_next": "weakest subject first: %s" % min(per_subject, key=lambda s: per_subject[s]["score"] / max(per_subject[s]["max"], 1)),
              "detail": detail}
    result["missed_count"] = sum(1 for r in detail if r.get("right") is False)
    result["missed_ids"] = [str(r["id"]) for r in detail if r.get("right") is False]
    missed_subjects = {}
    for r in detail:
        if r.get("right") is False:
            s = str(r.get("subject") or "general")
            missed_subjects[s] = missed_subjects.get(s, 0) + 1
    result["missed_subjects"] = missed_subjects
    # 0915 fire (queue row: postmortem JSON gains fastest/slowest answered
    # question ids): answered + timed rows only, min/max by seconds; omitted
    # when no timing data so old rows stay compatible. Pure addition.
    answered_timed = [(str(r["id"]), r["seconds"]) for r in detail
                      if r.get("seconds") is not None and r.get("given") is not None
                      and r.get("id") is not None]
    if answered_timed:
        fastest = min(answered_timed, key=lambda t: t[1])
        slowest = max(answered_timed, key=lambda t: t[1])
        result["fastest_qid"], result["fastest_seconds"] = fastest
        result["slowest_qid"], result["slowest_seconds"] = slowest
    if timings:
        result["per_question_seconds"] = {str(k): round(float(v), 1) for k, v in timings.items()}
    if elapsed_seconds and float(elapsed_seconds) > 0:
        result["elapsed_seconds"] = round(float(elapsed_seconds), 1)
    if store is not None:
        data = store.read()
        data.setdefault("exams", []).append(result)
        store.write(data)
    return result


def mock_test_history(store, name_contains="Mock", kind="mock"):
    """The mock-test lane over time: every logged mock test in log order with the
    score trend (delta vs the previous attempt) and which subject keeps hurting."""
    exams = (store.read().get("exams") or []) if store else []
    rows = [e for e in exams if isinstance(e, dict) and e.get("per_subject")
            and e.get("type", "mock") == kind]
    out = []
    prev = None
    for e in rows:
        detail = e.get("detail") or []
        missed = [{"id": str(r.get("id")), "subject": r.get("subject", ""), "marks": r.get("marks"),
                   "question": (r.get("question") or "")[:160]}
                  for r in detail if isinstance(r, dict) and r.get("right") is False
                  and r.get("id") is not None]
        # 1045 fire (card 115): per-test subject accuracy derived from the
        # stored detail rows, so the frontend can name the biggest accuracy
        # jump between consecutive mocks (derived from stored rows only).
        t_acc: dict = {}
        for r in (e.get("detail") or []):
            if not isinstance(r, dict) or not r.get("subject"):
                continue
            a = t_acc.setdefault(r["subject"], {"total": 0, "right": 0})
            a["total"] += 1
            if r.get("right") is True:
                a["right"] += 1
        t_subject_acc = [{"subject": s, "pct": round(100.0 * a["right"] / max(a["total"], 1), 1)}
                         for s, a in sorted(t_acc.items(), key=lambda kv: 100.0 * kv[1]["right"] / max(kv[1]["total"], 1))]
        row = {"name": e.get("name"), "score": e.get("score"), "max": e.get("max"),
               "minutes": e.get("minutes"), "date": e.get("date"), "weakest_subject": e.get("weakest_subject"),
               "missed_ids": [m["id"] for m in missed], "missed": missed,
               "subject_acc": t_subject_acc,
               "elapsed_seconds": e.get("elapsed_seconds"),
               # 0945 fire (queue row: history rows carry a fastest/slowest qid
               # summary; 1855 re-scope: history tests carry NO per_question_seconds)
               "fastest_qid": e.get("fastest_qid"), "fastest_seconds": e.get("fastest_seconds"),
               "slowest_qid": e.get("slowest_qid"), "slowest_seconds": e.get("slowest_seconds"),
               "delta_vs_prev": (round(e["score"] - prev, 1) if prev is not None and isinstance(e.get("score"), (int, float)) else None)}
        prev = e.get("score") if isinstance(e.get("score"), (int, float)) else prev
        out.append(row)
    weakest_counts = {}
    for row in out:
        if row["weakest_subject"]:
            weakest_counts[row["weakest_subject"]] = weakest_counts.get(row["weakest_subject"], 0) + 1
    chronic_weakest = max(weakest_counts, key=weakest_counts.get) if weakest_counts else None
    chronic_weakest_count = weakest_counts.get(chronic_weakest, 0) if chronic_weakest else 0
    acc: dict = {}
    for e in rows:
        for r in (e.get("detail") or []):
            if not isinstance(r, dict) or not r.get("subject"):
                continue
            a = acc.setdefault(r["subject"], {"total": 0, "right": 0})
            a["total"] += 1
            if r.get("right") is True:
                a["right"] += 1
    subject_accuracy = [{"subject": s, "total": a["total"], "right": a["right"],
                         "pct": round(100.0 * a["right"] / max(a["total"], 1), 1)}
                        for s, a in sorted(acc.items(), key=lambda kv: 100.0 * kv[1]["right"] / max(kv[1]["total"], 1))]
    return {"tests": out, "count": len(out), "chronic_weakest": chronic_weakest,
            "chronic_weakest_count": chronic_weakest_count,
            "trend": ("up" if len(out) > 1 and out[-1]["score"] > out[0]["score"]
                       else "down" if len(out) > 1 and out[-1]["score"] < out[0]["score"] else "flat"),
            "subject_accuracy": subject_accuracy}


def mock_test_drill(store, subject=None, n=3, provider=None):
    """Closes the loop: build -> submit -> history -> targeted drill. The drill
    fires at the chronic weakest subject from the mock history unless one is named."""
    hist = mock_test_history(store)
    target = subject or hist.get("chronic_weakest") or "physics"
    p = provider or get_provider()
    questions = generate_question_bank(target, n, provider=p)
    if hist.get("count"):
        reason = "chronic weakest across %d logged mock tests" % hist["count"]
    else:
        reason = "no mock history yet, drilling the named subject"
    return {"subject": target, "reason": reason, "questions": questions,
            "trend": hist.get("trend", "flat")}


def _latest_mock_missed(store):
    """Card 92 source: the latest logged mock's missed detail rows (right=False).
    Returns (name, rows); empty when no mock is logged or the store is None."""
    if store is None:
        return None, []
    exams = (store.read().get("exams") or [])
    mocks = [e for e in exams if isinstance(e, dict) and e.get("per_subject")
             and e.get("type", "mock") == "mock"]
    if not mocks:
        return None, []
    latest = mocks[-1]
    rows = [r for r in (latest.get("detail") or [])
            if isinstance(r, dict) and r.get("right") is False and r.get("id") is not None]
    return latest.get("name") or "your last mock", rows


def mock_test_missed_drill(store, n=5):
    """Card 92: serve EXACTLY the questions missed on the latest mock, so a
    retry drill is the same paper's wounds, not a fresh generated bank.
    Questions carry question text only (options None): typed answers, graded
    by the marking scheme on submit. Pure store read, no LLM here."""
    name, rows = _latest_mock_missed(store)
    hist = mock_test_history(store) if store else {"trend": "flat"}
    qs = [{"id": str(r["id"]), "question": r.get("question", ""),
           "options": None, "answer_index": None, "why": None} for r in rows[:n]]
    if rows:
        reason = "exactly the %d questions you missed on %s" % (len(rows), name)
    else:
        reason = "nothing missed on the last mock"
    return {"subject": "Missed from %s" % (name or "your last mock"),
            "reason": reason, "trend": hist.get("trend", "flat"),
            "questions": qs, "missed_total": len(rows)}


def mock_test_missed_drill_submit(store, answers=None, n=5, provider=None):
    """Card 92 closes the loop: grade typed answers on exactly the latest
    mock's missed questions with the marking scheme, then log one drill row
    so mock history's kind=drill lane keeps showing the retry attempts."""
    answers = answers or {}
    name, rows = _latest_mock_missed(store)
    p = provider or get_provider()
    detail, scored = [], 0.0
    for r in rows[:n]:
        qid = str(r["id"])
        given = answers.get(qid)
        grade = grade_with_marking_scheme(r.get("question", ""), given or "", max_marks=4, provider=p)
        marks = min(float(grade.get("marks", 0) or 0), 4)
        right = marks >= 4
        scored += marks
        detail.append({"id": qid, "subject": r.get("subject", ""), "given": given,
                       "marks": marks, "right": right})
    max_marks = len(rows[:n]) * 4
    subjects = [r.get("subject", "") for r in rows[:n] if r.get("subject")]
    weakest = max(set(subjects), key=subjects.count) if subjects else "missed"
    if rows and detail:
        still_wrong = sum(1 for d_ in detail if not d_["right"])
        drill_next = ("missed ones cleared: keep them in tomorrow's drill" if still_wrong == 0
                      else "%d still missed after the retry: redo those tomorrow" % still_wrong)
    else:
        drill_next = "redo the wrong ones tomorrow: spaced repeat"
    result = {"name": "Drill: missed retry (%s)" % (name or "your last mock"), "type": "drill",
              "subject": "Missed from %s" % (name or "your last mock"),
              "score": round(scored, 1), "max": max_marks, "minutes": 0,
              "per_subject": {weakest or "missed": {"score": round(scored, 1), "max": max_marks}},
              "weakest_subject": weakest or "missed",
              "drill_next": drill_next,
              "detail": detail}
    if store is not None and rows:
        data = store.read()
        data.setdefault("exams", []).append(result)
        store.write(data)
    return result


def mock_test_drill_submit(store, subject, answers=None, n=3, provider=None):
    """Closes the drill loop too: grade a drill attempt against the same
    deterministic set mock_test_drill builds, then log it as a drill row so the
    history lane can show drills apart from mocks (the kind filter)."""
    answers = answers or {}
    p = provider or get_provider()
    questions = generate_question_bank(subject, n, provider=p)
    detail, scored = [], 0
    for q in questions:
        qid = q.get("id")
        given = answers.get(qid)
        if "answer_index" in q:
            right = given is not None and given == q["answer_index"]
            marks = 4 if right else 0
        else:
            grade = grade_with_marking_scheme(q.get("question", ""), given or "", max_marks=4)
            marks = min(float(grade.get("marks", 0) or 0), 4)
            right = marks >= 4
        scored += marks
        detail.append({"id": qid, "subject": subject, "given": given, "marks": marks, "right": right})
    max_marks = len(questions) * 4
    result = {"name": "Drill: %s" % subject, "type": "drill", "subject": subject,
              "score": round(scored, 1), "max": max_marks, "minutes": 0,
              "per_subject": {subject: {"score": round(scored, 1), "max": max_marks}},
              "weakest_subject": subject,
              "drill_next": "redo the wrong ones tomorrow: spaced repeat on %s" % subject,
              "detail": detail}
    if store is not None:
        data = store.read()
        data.setdefault("exams", []).append(result)
        store.write(data)
    return result

def weakness_delta(before, after, threshold=3.0):
    """Did the focused drill work? Compares topic weakness before vs after a practice block: improved / stuck / worse per topic, best and worst movers. Pure function, keyless and deterministic."""
    before = before or {}
    after = after or {}
    rows = []
    for t in set(list(before.keys()) + list(after.keys())):
        b = before.get(t)
        a = after.get(t)
        if b is None or a is None:
            continue
        delta = round(float(b) - float(a), 1)
        verdict = 'improved' if delta >= threshold else ('worse' if delta <= -threshold else 'stuck')
        rows.append({'topic': t, 'before': float(b), 'after': float(a), 'delta': delta, 'verdict': verdict})
    rows.sort(key=lambda r: r['delta'], reverse=True)
    return {'topics': rows,
            'best': rows[0]['topic'] if rows else None,
            'worst': rows[-1]['topic'] if rows else None}

def exam_eve_triage(topics, hours):
    """When hours left are fewer than hours needed: keep topics by marks-per-hour density, in order, until the budget fills; name what is dropped and the marks forgone. Pure function, keyless and deterministic."""
    budget = float(hours)
    rows = [{'topic': t.get('topic', ''), 'marks': float(t.get('marks', 0)),
             'hours': float(t.get('hours', 0))} for t in topics or []]
    rows = [r for r in rows if r['hours'] > 0]
    for r in rows:
        r['density'] = round(r['marks'] / r['hours'], 2)
    rows.sort(key=lambda r: r['density'], reverse=True)
    keep, dropped, used = [], [], 0.0
    for r in rows:
        if used + r['hours'] <= budget + 1e-9:
            keep.append({'topic': r['topic'], 'marks': r['marks'], 'hours': r['hours'], 'density': r['density']})
            used = round(used + r['hours'], 2)
        else:
            dropped.append({'topic': r['topic'], 'marks_forgone': r['marks']})
    return {'keep': keep, 'dropped': dropped,
            'hours_budget': budget, 'hours_used': used,
            'marks_kept': round(sum(k['marks'] for k in keep), 1),
            'marks_forgone': round(sum(d['marks_forgone'] for d in dropped), 1)}


def spaced_review(entries, today):
    """When should each topic be drilled next? Expanding review intervals from the last drill verdict: improved doubles the gap (3, 6, 12... capped at 30), stuck waits 2 days, worse re-drills the next day. Due-today list is ordered worst-first. Pure function, keyless and deterministic."""
    from datetime import date, timedelta
    try:
        today_d = date.fromisoformat(str(today))
    except Exception:
        return {'error': 'bad today', 'due': [], 'waiting': []}
    hist = {}
    for e in entries or []:
        t = str(e.get('topic', ''))
        try:
            d = date.fromisoformat(str(e.get('date', '')))
        except Exception:
            continue
        v = e.get('verdict', 'stuck')
        if v not in ('improved', 'stuck', 'worse'):
            v = 'stuck'
        hist.setdefault(t, []).append((d, v))
    due, waiting = [], []
    rank = {'worse': 0, 'stuck': 1, 'improved': 2}
    for t, rows in hist.items():
        rows.sort(key=lambda r: r[0])
        last_d, last_v = rows[-1]
        streak = 0
        for _, v in reversed(rows):
            if v == 'improved':
                streak += 1
            else:
                break
        if last_v == 'improved':
            interval = min(3 * (2 ** max(streak - 1, 0)), 30)
        elif last_v == 'stuck':
            interval = 2
        else:
            interval = 1
        due_d = last_d + timedelta(days=interval)
        row = {'topic': t, 'last_date': last_d.isoformat(), 'last_verdict': last_v,
               'streak': streak, 'interval_days': interval, 'due': due_d.isoformat()}
        (due if due_d <= today_d else waiting).append(row)
    due.sort(key=lambda r: (rank[r['last_verdict']], r['last_date']))
    waiting.sort(key=lambda r: r['due'])
    return {'today': today_d.isoformat(), 'due': due, 'waiting': waiting}

def mock_volatility(scores):
    """Is the mock-score line steady or swingy? Mean, spread and first-half vs second-half trend over the mock history; a wide spread reads as a shaky level, not one bad day. Pure function, keyless and deterministic."""
    vals = []
    for s in scores or []:
        if isinstance(s, dict):
            s = s.get('score')
        try:
            vals.append(float(s))
        except (TypeError, ValueError):
            continue
    n = len(vals)
    if n == 0:
        return {'n': 0, 'mean': None, 'stdev': None, 'cv': None,
                'spread_verdict': 'unknown', 'trend': 'unknown', 'best': None, 'worst': None}
    mean = sum(vals) / n
    stdev = 0.0
    if n >= 2:
        stdev = (sum((x - mean) ** 2 for x in vals) / (n - 1)) ** 0.5
    cv = (stdev / mean) if mean else 0.0
    spread = 'swingy' if cv >= 0.15 else ('uneven' if cv >= 0.08 else 'steady')
    if n >= 4:
        half = n // 2
        first = sum(vals[:half]) / half
        rest = vals[half:]
        second = sum(rest) / len(rest)
        trend = 'up' if second - first >= 2 else ('down' if first - second >= 2 else 'flat')
    else:
        trend = 'unknown'
    return {'n': n, 'mean': round(mean, 1), 'stdev': round(stdev, 1), 'cv': round(cv, 3),
            'spread_verdict': spread, 'trend': trend,
            'best': max(vals), 'worst': min(vals)}


def card_leeches(reviews, threshold=3):
    """Which flashcards keep failing? A card failed on threshold of its last five reviews is a leech: rewrite it or demote it. Pure function, keyless and deterministic."""
    hist = {}
    for r in reviews or []:
        card = r.get('card') if isinstance(r, dict) else None
        ok = r.get('ok') if isinstance(r, dict) else None
        if card is None or ok is None:
            continue
        hist.setdefault(str(card), []).append(bool(ok))
    leeches = []
    for card, oks in hist.items():
        last5 = oks[-5:]
        fails = sum(1 for o in last5 if not o)
        if fails >= threshold:
            leeches.append({'card': card, 'attempts': len(oks), 'fails': sum(1 for o in oks if not o),
                            'last5_fails': fails, 'fail_rate': round(fails / len(oks), 2)})
    leeches.sort(key=lambda l: (-l['last5_fails'], l['fail_rate']))
    return {'leeches': leeches, 'checked': len(hist), 'clean': len(hist) - len(leeches)}

def mistake_recurrence(mistakes, window_days=7, today=None):
    """Which mistakes are coming back? A topic with two or more diary entries inside the window means the fix did not stick: per-topic counts, worst first. Pure function, keyless and deterministic."""
    from datetime import date, timedelta
    try:
        today_d = date.fromisoformat(str(today))
    except Exception:
        return {'error': 'bad today', 'topics': [], 'repeating': []}
    try:
        window = max(int(window_days), 1)
    except Exception:
        window = 7
    topics = {}
    for m in mistakes or []:
        t = str(m.get('topic', '')) if isinstance(m, dict) else ''
        try:
            d = date.fromisoformat(str(m.get('date', ''))) if isinstance(m, dict) else None
        except Exception:
            d = None
        if not t or d is None:
            continue
        topics.setdefault(t, []).append(d)
    rows, repeating = [], []
    for t, dates in topics.items():
        dates.sort()
        cutoff = today_d - timedelta(days=window - 1)
        in_window = sum(1 for d in dates if d >= cutoff)
        verdict = 'repeating' if in_window >= 2 else 'clear'
        row = {'topic': t, 'total': len(dates), 'in_window': in_window,
               'last_date': dates[-1].isoformat(), 'verdict': verdict}
        rows.append(row)
        if verdict == 'repeating':
            repeating.append(t)
    rows.sort(key=lambda r: (-r['in_window'], r['last_date']))
    return {'today': today_d.isoformat(), 'window_days': window,
            'topics': rows, 'repeating': repeating}


def topic_rust(entries, today, stale_days=5):
    """Which topics are going rusty? No drill for stale_days means decay risk; the rust list is ordered worst-first by days idle, last verdict attached. Pure function, keyless and deterministic."""
    from datetime import date
    try:
        today_d = date.fromisoformat(str(today))
    except Exception:
        return {'error': 'bad today', 'rusty': [], 'fresh': 0}
    try:
        stale = max(int(stale_days), 0)
    except Exception:
        stale = 5
    topics = {}
    for e in entries or []:
        t = str(e.get('topic', '')) if isinstance(e, dict) else ''
        try:
            d = date.fromisoformat(str(e.get('date', '')))
        except Exception:
            continue
        v = e.get('verdict', 'stuck')
        if v not in ('improved', 'stuck', 'worse'):
            v = 'stuck'
        prev = topics.get(t)
        if prev is None or d >= prev[0]:
            topics[t] = (d, v)
    rank = {'worse': 0, 'stuck': 1, 'improved': 2}
    rusty, fresh = [], 0
    for t, (d, v) in topics.items():
        idle = (today_d - d).days
        if idle >= stale:
            rusty.append({'topic': t, 'last_date': d.isoformat(), 'idle_days': idle,
                          'last_verdict': v})
        else:
            fresh += 1
    rusty.sort(key=lambda r: (-r['idle_days'], rank[r['last_verdict']], r['topic']))
    return {'today': today_d.isoformat(), 'stale_days': stale, 'rusty': rusty, 'fresh': fresh}

def section_strategy(sections, minutes):
    """In what order should the paper be attempted? Sections go by marks-per-minute, cheapest marks first; the clock running out mid-section marks it partial and names what is skipped with the marks forgone. Pure function, keyless and deterministic."""
    budget = float(minutes)
    rows = []
    for s in sections or []:
        if not isinstance(s, dict):
            continue
        name = str(s.get('name', ''))
        marks = float(s.get('marks', 0))
        mins = float(s.get('minutes', 0))
        if not name or mins <= 0:
            continue
        rows.append({'name': name, 'marks': marks, 'minutes': mins, 'density': round(marks / mins, 2)})
    rows.sort(key=lambda r: r['density'], reverse=True)
    plan, skipped, used = [], [], 0.0
    for i, r in enumerate(rows):
        left = budget - used
        if left <= 0:
            skipped.append({'name': r['name'], 'marks_forgone': r['marks']})
            continue
        if r['minutes'] <= left + 1e-9:
            plan.append({'name': r['name'], 'marks': r['marks'], 'minutes': r['minutes'], 'share': 1.0})
            used = round(used + r['minutes'], 2)
        else:
            frac = round(left / r['minutes'], 2)
            plan.append({'name': r['name'], 'marks': round(r['marks'] * frac, 1),
                         'minutes': round(left, 2), 'share': frac, 'partial': True})
            used = budget
            skipped.extend({'name': x['name'], 'marks_forgone': x['marks']} for x in rows[i + 1:])
            break
    return {'minutes_budget': budget, 'minutes_used': used, 'plan': plan, 'skipped': skipped}


def score_projection(scores, exam_date, today):
    """Where does the mock trend land on exam day? Least-squares line over the dated mock history, projected to the exam date, slope named. Pure function, keyless and deterministic."""
    from datetime import date
    try:
        exam_d = date.fromisoformat(str(exam_date))
        today_d = date.fromisoformat(str(today))
    except Exception:
        return {'error': 'bad date', 'projection': None}
    pts = []
    for s in scores or []:
        if not isinstance(s, dict):
            continue
        try:
            d = date.fromisoformat(str(s.get('date', '')))
            v = float(s.get('score'))
        except (TypeError, ValueError):
            continue
        pts.append((d, v))
    if not pts:
        return {'error': 'no scores', 'n': 0, 'projection': None}
    pts.sort(key=lambda p: p[0])
    x0 = pts[0][0].toordinal()
    xs = [d.toordinal() - x0 for d, _ in pts]
    ys = [v for _, v in pts]
    n = len(pts)
    mean_x = sum(xs) / n
    mean_y = sum(ys) / n
    if n >= 2 and any(x != mean_x for x in xs):
        slope = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys)) / sum((x - mean_x) ** 2 for x in xs)
        intercept = mean_y - slope * mean_x
    else:
        slope, intercept = 0.0, mean_y
    exam_x = exam_d.toordinal() - x0
    today_x = today_d.toordinal() - x0
    projection = intercept + slope * exam_x
    trend = 'up' if slope >= 0.1 else ('down' if slope <= -0.1 else 'flat')
    return {'n': n, 'slope_per_day': round(slope, 3), 'trend': trend,
            'current_estimate': round(intercept + slope * today_x, 1),
            'exam_projection': round(projection, 1),
            'exam_days_left': exam_x - today_x}

def confidence_crosscheck(entries, gap=2.0):
    """Where does confidence outrun results? Topics rated confident whose drills still went badly: the overconfidence list, biggest gap first. Pure function, keyless and deterministic."""
    result_scores = {'improved': 5.0, 'stuck': 2.5, 'worse': 1.0}
    try:
        min_gap = float(gap)
    except Exception:
        min_gap = 2.0
    rows, aligned = [], 0
    for e in entries or []:
        if not isinstance(e, dict):
            continue
        t = str(e.get('topic', ''))
        result = e.get('result', 'stuck')
        if result not in result_scores or not t:
            continue
        try:
            conf = float(e.get('confidence', 3))
        except (TypeError, ValueError):
            continue
        conf = max(1.0, min(5.0, conf))
        g = round(conf - result_scores[result], 1)
        if result == 'improved':
            aligned += 1
        elif g >= min_gap:
            rows.append({'topic': t, 'confidence': conf, 'result': result, 'gap': g})
        else:
            aligned += 1
    rows.sort(key=lambda r: (-r['gap'], r['topic']))
    return {'gap_threshold': min_gap, 'overconfident': rows, 'aligned': aligned}
