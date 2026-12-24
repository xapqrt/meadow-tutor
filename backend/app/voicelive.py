"""Live interruptible voice tutor WebSocket (`/api/voice/live?doc=<id>`).

Implements `docs/voice-live-protocol.md`:
- Manages the on-demand `voice/` subprocess (`voice/.venv/bin/python voice/server.py`),
  starting it on the first live session and stopping it after 5 minutes idle.
- Streams mic PCM16 audio to the local STT server for partial/final transcripts,
  semantic end-of-turn detection, and barge-in detection (>300 ms speech while speaking).
- Ports `frontend/src/Director.tsx`'s `spoken()` and sentence splitting to Python so
  teacher text streams cleanly into speakable sentences (fences, display maths, and
  `[[doc:page]]` citations skipped; `$K_c$` -> `"K c"`; inline cues emitted before
  the sentence they precede).
- Caches short backchannel clips per `(tts, voice)` so the tutor responds instantly
  while Gemini thinks.
"""
from __future__ import annotations

import asyncio
import base64
import collections
import json
import logging
import os
import random
import re
import signal
import subprocess
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx
import websockets
from fastapi import WebSocket, WebSocketDisconnect

from . import fmt, library, llm, teacher

log = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parents[2]
VOICE_DIR = ROOT / "voice"
VOICE_PYTHON = VOICE_DIR / ".venv" / "bin" / "python"
VOICE_SERVER = VOICE_DIR / "server.py"
VOICE_HOST = os.environ.get("JEE_VOICE_HOST", "127.0.0.1")
VOICE_PORT = int(os.environ.get("JEE_VOICE_PORT", "8796"))
VOICE_BASE_URL = os.environ.get("JEE_VOICE_URL", f"http://{VOICE_HOST}:{VOICE_PORT}")
VOICE_WS_URL = os.environ.get("JEE_VOICE_WS_URL", f"ws://{VOICE_HOST}:{VOICE_PORT}/stt")
IDLE_SHUTDOWN_S = float(os.environ.get("JEE_VOICE_IDLE_S", "300"))  # 5 minutes

BACKCHANNEL_PHRASES = ["Mm-hm.", "Okay.", "Right, so...", "Got it.", "Let's see..."]
BARGE_IN_MS = 500.0
FIRST_CLAUSE_WORDS = 7
BACKCHANNELS = os.environ.get("JEE_VOICE_BACKCHANNELS") == "1"

_INTERRUPT_KEYWORDS = frozenset({
    "stop", "wait", "hold", "pause", "repeat", "sorry", "excuse", "no",
    "why", "what", "how", "when", "where", "nahi", "ruko",
    "but", "actually", "can", "could", "is", "does", "do", "kya", "kyun", "kaise", "matlab", "arre",
})


def is_echo_transcript(candidate: str, spoken_texts: list[str] | collections.deque[str]) -> bool:
    """Return True when a student STT transcript looks like leaked teacher playback."""
    c_toks = re.findall(r"[a-z0-9']+", (candidate or "").lower())
    if not c_toks:
        return True
    if not spoken_texts:
        return False
    # Short explicit interrupt or question words are always real student input.
    if len(c_toks) <= 2 and all(t in _INTERRUPT_KEYWORDS for t in c_toks):
        return False

    ref_toks = re.findall(r"[a-z0-9']+", " ".join(spoken_texts).lower())
    if not ref_toks:
        return False
    ref_set = set(ref_toks)
    if len(c_toks) == 1:
        return c_toks[0] in ref_set and c_toks[0] not in _INTERRUPT_KEYWORDS

    overlap = sum(1 for t in c_toks if t in ref_set) / len(c_toks)
    # The student starting with a question or interruption is real input unless it repeats the teacher nearly word for word.
    if c_toks[0] in _INTERRUPT_KEYWORDS and overlap < 0.9:
        return False
    if len(c_toks) >= 3 and len(ref_toks) >= 3:
        ref_3grams = {tuple(ref_toks[i:i + 3]) for i in range(len(ref_toks) - 2)}
        if overlap >= 0.6 and any(tuple(c_toks[i:i + 3]) in ref_3grams for i in range(len(c_toks) - 2)):
            return True
    return overlap >= (0.67 if len(c_toks) <= 3 else 0.8)

CUE_RE = re.compile(r"\[(focus|animate|pause|step|highlight|open):([^\]]+)\]")
FENCE_RE = re.compile(r"```[\s\S]*?```")
DISPLAY_MATH_RE = re.compile(r"\$\$[\s\S]*?\$\$")
INLINE_MATH_RE = re.compile(r"\$([^$\n]+)\$")
CITATION_RE = re.compile(r"\(?\[\[[^\]]*\]\]\)?")

ABBREVIATIONS = frozenset({
    "e.g.", "i.e.", "vs.", "viz.", "cf.", "al.", "approx.",
    "mr.", "mrs.", "ms.", "dr.", "prof.", "sr.", "jr.", "st.",
    "eq.", "fig.", "no.", "vol.", "sec.", "min.", "max.", "dept.",
    "a.m.", "p.m.",
})
MAY_END_SENTENCE_ABBR = frozenset({"etc."})

FILLERS = frozenset({"um", "uh", "uhh", "umm", "er", "erm", "ah", "hmm", "hm", "like"})
DANGLING_WORDS = frozenset({
    "and", "or", "but", "so", "because", "if", "when", "while", "although", "though",
    "that", "which", "who", "whom", "whose", "where", "than", "then",
    "to", "of", "in", "on", "at", "for", "with", "from", "by", "about", "into", "between", "as",
    "like", "the", "a", "an", "my", "your", "our", "their", "this", "these", "those",
    "is", "are", "was", "were", "be", "been", "being", "have", "has", "had",
    "do", "does", "did", "can", "could", "would", "should", "will", "shall", "may", "might",
    "um", "uh", "uhh", "umm", "er", "erm", "ah", "hmm", "hm", "well", "mean", "equals",
})
STANDALONE_REPLIES = frozenset({
    "yes", "yeah", "yep", "no", "nope", "nah", "ok", "okay", "sure", "right", "correct",
    "true", "false", "got it", "i see", "thanks", "thank you", "next", "repeat", "stop",
    "wait", "done", "clear", "maybe", "unsure", "skip", "a", "b", "c", "d", "zero", "one", "two",
})

_LATEX_WORDS = {
    "rightleftharpoons": " in equilibrium with ",
    "Leftrightarrow": " if and only if ",
    "leftrightarrow": " to and from ",
    "Rightarrow": " implies ",
    "rightarrow": " goes to ",
    "leftarrow": " from ",
    "to": " to ",
    "approx": " approximately ",
    "propto": " proportional to ",
    "equiv": " equivalent to ",
    "neq": " not equal to ",
    "ne": " not equal to ",
    "leq": " less than or equal to ",
    "le": " less than or equal to ",
    "geq": " greater than or equal to ",
    "ge": " greater than or equal to ",
    "times": " times ",
    "cdot": " times ",
    "pm": " plus or minus ",
    "infty": " infinity ",
    "Delta": " delta ",
    "delta": " delta ",
    "alpha": " alpha ",
    "beta": " beta ",
    "gamma": " gamma ",
    "theta": " theta ",
    "lambda": " lambda ",
    "omega": " omega ",
    "Omega": " ohm ",
    "sigma": " sigma ",
    "pi": " pi ",
    "mu": " mu ",
    "rho": " rho ",
    "tau": " tau ",
    "phi": " phi ",
    "deg": " degrees ",
    "circ": " degrees ",
    "sum": " sum ",
    "int": " integral ",
    "partial": " partial ",
    "nabla": " del ",
}

_FRAC_RE = re.compile(r"\\d?frac\{([^{}]*)\}\{([^{}]*)\}")
_SQRT_RE = re.compile(r"\\sqrt\{([^{}]*)\}")
_TEXT_WRAP_RE = re.compile(r"\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^}]*)\}")
_LATEX_CMD_RE = re.compile(r"\\([a-zA-Z]+)")


def _latex_to_speech(expr: str) -> str:
    """Turn inline LaTeX like `K_c` or `\\frac{a}{b}` into speakable words."""
    s = expr
    s = _TEXT_WRAP_RE.sub(r" \1 ", s)
    # Iteratively flatten simple fractions & square roots
    for _ in range(3):
        ns = _FRAC_RE.sub(r" \1 over \2 ", s)
        ns = _SQRT_RE.sub(r" square root of \1 ", ns)
        if ns == s:
            break
        s = ns
    s = re.sub(r"\^\{?2\}?(?![0-9A-Za-z])", " squared ", s)
    s = re.sub(r"\^\{?3\}?(?![0-9A-Za-z])", " cubed ", s)
    s = _LATEX_CMD_RE.sub(lambda m: _LATEX_WORDS.get(m.group(1), " "), s)
    # Turn subscripts/superscripts into spaces so K_c -> "K c" instead of "Kc"
    s = s.replace("^", " ").replace("_", " ")
    s = s.replace("{", "").replace("}", "")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def spoken(s: str, *, keep_cues: bool = False) -> str:
    """Port of `frontend/src/Director.tsx`'s `spoken()`: Markdown/LaTeX/citations -> speakable text.

    Fenced code blocks (```ui, ```manim, ```meta, ...) and display maths ($$...$$) are skipped.
    Inline maths like `$K_c$` become `"K c"`. Citations like `[[35:2]]` are removed.
    """
    if not s:
        return ""
    placeholders: list[str] = []
    out = s
    if keep_cues:
        def _stash(m: re.Match) -> str:
            idx = len(placeholders)
            placeholders.append(m.group(0))
            return f" \uE000CUE{idx}\uE001 "
        out = CUE_RE.sub(_stash, out)

    out = FENCE_RE.sub(" ", out)
    out = DISPLAY_MATH_RE.sub(" ", out)
    out = INLINE_MATH_RE.sub(lambda m: _latex_to_speech(m.group(1)), out)
    out = CITATION_RE.sub("", out)
    out = re.sub(r"==([^=]+)==", r"\1", out)
    out = re.sub(r"\*\*([^*]+)\*\*", r"\1", out)
    out = re.sub(r"(^|\s)[*_]([^*_]+)[*_]", r"\1\2", out)
    out = re.sub(r"\|\|([^|]+)\|\|", r"\1", out)  # spoiler tags spoken cleanly
    out = re.sub(r"`([^`]+)`", r"\1", out)
    out = re.sub(r"^\s*(?:>|#{1,6}|[-*+]|\d+\.)\s+", "", out, flags=re.MULTILINE)
    out = re.sub(r"\s+([.,;:!?])", r"\1", out)
    out = re.sub(r"\s{2,}", " ", out).strip()

    if keep_cues and placeholders:
        for idx, cue in enumerate(placeholders):
            out = out.replace(f"\uE000CUE{idx}\uE001", cue)
        out = re.sub(r"\s{2,}", " ", out).strip()
    return out


def parse_spoken_segments(raw: str) -> list[dict]:
    """Extract ordered `{text, cues}` segments from teacher prose (fences/citations stripped)."""
    clean = spoken(raw, keep_cues=True)
    if not clean:
        return []
    segments: list[dict] = []
    pos = 0
    pending: list[dict] = []
    for m in CUE_RE.finditer(clean):
        before = clean[pos:m.start()].strip()
        if before:
            segments.append({"text": before, "cues": pending})
            pending = []
        pending.append({"kind": m.group(1), "arg": m.group(2).strip()})
        pos = m.end()
    tail = clean[pos:].strip()
    if tail or pending:
        segments.append({"text": tail, "cues": pending})
    return segments


def _is_non_splitting_dot(text: str, dot_idx: int) -> bool:
    prev = text[dot_idx - 1] if dot_idx > 0 else ""
    nxt = text[dot_idx + 1] if dot_idx + 1 < len(text) else ""
    if prev.isdigit() and nxt.isdigit():
        return True
    if nxt == ".":
        return True

    start = dot_idx
    while start > 0 and (text[start - 1].isalnum() or text[start - 1] == "."):
        start -= 1
    token = text[start:dot_idx + 1].lower()
    if token in ABBREVIATIONS:
        return True
    if token in MAY_END_SENTENCE_ABBR:
        rest = text[dot_idx + 1:].lstrip()
        return not (rest and rest[0].isupper())
    if re.fullmatch(r"[a-z]\.", token):
        return True
    if re.fullmatch(r"(?:[a-z]\.){2,}", token):
        return True
    tail = ".".join(token.split(".")[-3:])
    if tail in ABBREVIATIONS:
        return True
    return False


def split_sentences(text: str) -> list[str]:
    """Split plain text into sentences without breaking abbreviations or decimals."""
    src = text.strip()
    if not src:
        return []
    out: list[str] = []
    start = 0
    i = 0
    n = len(src)
    while i < n:
        ch = src[i]
        if ch not in ".!?":
            i += 1
            continue
        if ch == "." and _is_non_splitting_dot(src, i):
            i += 1
            continue
        end = i + 1
        while end < n and src[end] in ".!?":
            end += 1
        while end < n and src[end] in "\"'”’)]":
            end += 1
        if end >= n or src[end].isspace():
            piece = src[start:end].strip()
            if piece:
                out.append(piece)
            while end < n and src[end].isspace():
                end += 1
            start = end
            i = end
            continue
        i += 1
    tail = src[start:].strip()
    if tail:
        out.append(tail)
    return out


class StreamingSentenceSplitter:
    """Incrementally turns streamed teacher Markdown into `{text, cues}` sentence units.

    Skips fenced code blocks (```...```) and display maths ($$...$$) even when markers
    split across chunk boundaries, holds back unclosed inline `$...$` or `[...]` spans
    (citations and cues), and attaches cues to the sentence they precede.
    """

    def __init__(self) -> None:
        self._raw = ""
        self._in_fence = False
        self._in_display_math = False
        self._prose_buf = ""
        self._pending_cues: list[dict] = []
        self._spoke = False  # nothing said yet this turn: the first clause may go out before its sentence ends

    def feed(self, delta: str) -> list[dict]:
        if not delta:
            return []
        self._raw += delta
        self._drain_raw(final=False)
        return self._drain_prose(final=False)

    def flush(self) -> list[dict]:
        self._drain_raw(final=True)
        out = self._drain_prose(final=True)
        if self._pending_cues:
            out.append({"text": "", "cues": self._pending_cues})
            self._pending_cues = []
        return out

    def _drain_raw(self, *, final: bool) -> None:
        while self._raw:
            if self._in_fence:
                idx = self._raw.find("```")
                if idx == -1:
                    # Keep last 2 chars in case ``` splits across chunks
                    if final:
                        self._raw = ""
                    elif len(self._raw) > 2:
                        self._raw = self._raw[-2:]
                    return
                self._raw = self._raw[idx + 3:]
                self._in_fence = False
                self._prose_buf += " "
                continue

            if self._in_display_math:
                idx = self._raw.find("$$")
                if idx == -1:
                    if final:
                        self._raw = ""
                    elif len(self._raw) > 1:
                        self._raw = self._raw[-1:]
                    return
                self._raw = self._raw[idx + 2:]
                self._in_display_math = False
                self._prose_buf += " "
                continue

            fi = self._raw.find("```")
            di = self._raw.find("$$")
            if fi == -1 and di == -1:
                if final:
                    self._prose_buf += self._raw
                    self._raw = ""
                    return
                # Hold back trailing backticks or dollar signs that could open a block
                hold = 0
                if self._raw.endswith("``"):
                    hold = 2
                elif self._raw.endswith("`") or self._raw.endswith("$"):
                    hold = 1
                if hold:
                    take = self._raw[:-hold]
                    self._raw = self._raw[-hold:]
                else:
                    take = self._raw
                    self._raw = ""
                self._prose_buf += take
                return

            if fi != -1 and (di == -1 or fi < di):
                self._prose_buf += self._raw[:fi]
                self._raw = self._raw[fi + 3:]
                self._in_fence = True
            else:
                self._prose_buf += self._raw[:di]
                self._raw = self._raw[di + 2:]
                self._in_display_math = True

    def _safe_cut(self, text: str) -> int:
        """Return index up to which `text` has no unclosed `$` or `[` (for citations/cues)."""
        # Unclosed single `$`
        in_math = False
        math_start = -1
        for i, ch in enumerate(text):
            if ch == "$":
                if not in_math:
                    in_math = True
                    math_start = i
                else:
                    in_math = False
                    math_start = -1
        cut = math_start if in_math else len(text)

        # Unclosed `[` (could be `[open:...]`, `[focus:...]`, or `[[35:2]]`)
        depth = 0
        bracket_start = -1
        for i in range(cut):
            ch = text[i]
            if ch == "[":
                if depth == 0:
                    bracket_start = i
                depth += 1
            elif ch == "]" and depth > 0:
                depth -= 1
                if depth == 0:
                    bracket_start = -1
        if depth > 0 and bracket_start != -1:
            cut = min(cut, bracket_start)
        return cut

    def _emit_chunk(self, chunk: str) -> list[dict]:
        """Extract cues and speakable text from a completed chunk."""
        out: list[dict] = []
        clean = spoken(chunk, keep_cues=True)
        if not clean:
            return out
        pos = 0
        for m in CUE_RE.finditer(clean):
            before = clean[pos:m.start()].strip()
            if before:
                out.append({"text": before, "cues": self._pending_cues})
                self._pending_cues = []
            self._pending_cues.append({"kind": m.group(1), "arg": m.group(2).strip()})
            pos = m.end()
        tail = clean[pos:].strip()
        if tail:
            out.append({"text": tail, "cues": self._pending_cues})
            self._pending_cues = []
        return out

    def _drain_prose(self, *, final: bool) -> list[dict]:
        out: list[dict] = []
        if final:
            if self._prose_buf.strip():
                # Split remaining buffer into sentences keeping cues attached in order
                segs = parse_spoken_segments(self._prose_buf)
                for seg in segs:
                    cues = self._pending_cues + seg["cues"]
                    self._pending_cues = []
                    parts = split_sentences(seg["text"])
                    if not parts:
                        self._pending_cues.extend(cues)
                        continue
                    for idx, p in enumerate(parts):
                        out.append({"text": p, "cues": cues if idx == 0 else []})
            self._prose_buf = ""
            return out

        limit = self._safe_cut(self._prose_buf)
        if limit <= 0:
            return out
        # Look for sentence boundaries or paragraph breaks inside prose[:limit]
        scan = self._prose_buf[:limit]
        last_emitted = 0
        i = 0
        n = len(scan)
        in_math = False  # never split inside closed inline maths like $(x_1, y_1)$
        while i < n:
            ch = scan[i]
            if ch == "$":
                in_math = not in_math
                i += 1
                continue
            if in_math:
                i += 1
                continue
            # Paragraph break (\n\n)
            if ch == "\n" and i + 1 < n and scan[i + 1] == "\n":
                # Avoid splitting inside an unclosed cue/citation right before \n\n (already guarded by limit)
                chunk = scan[last_emitted:i].strip()
                if chunk:
                    out.extend(self._emit_chunk(chunk))
                j = i + 2
                while j < n and scan[j].isspace():
                    j += 1
                last_emitted = j
                i = j
                continue
            # The first thing said in a turn: a long enough clause can go to the voice before its sentence
            # ends, so speech starts about a second sooner.
            if not self._spoke and ch in ",;:\u2014" and i + 1 < n and scan[i + 1].isspace() \
                    and len(scan[last_emitted:i].split()) >= FIRST_CLAUSE_WORDS:
                chunk = scan[last_emitted:i + 1].strip()
                emitted = self._emit_chunk(chunk)
                if emitted:
                    out.extend(emitted)
                    self._spoke = True
                    last_emitted = i + 2
                    i += 2
                    continue
            if ch in ".!?":
                if ch == "." and _is_non_splitting_dot(scan, i):
                    i += 1
                    continue
                end = i + 1
                while end < n and scan[end] in ".!?":
                    end += 1
                while end < n and scan[end] in "\"'”’)]":
                    end += 1
                # Must be followed by whitespace inside `scan` (not end-of-stream yet)
                if end < n and scan[end].isspace():
                    chunk = scan[last_emitted:end].strip()
                    if chunk:
                        emitted = self._emit_chunk(chunk)
                        out.extend(emitted)
                        self._spoke = self._spoke or bool(emitted)
                    while end < n and scan[end].isspace():
                        end += 1
                    last_emitted = end
                    i = end
                    continue
            i += 1

        if last_emitted > 0:
            self._prose_buf = self._prose_buf[last_emitted:]
        return out


# ---------------- Signals, EoT heuristic, word timings ----------------

def _norm_word(w: str) -> str:
    return re.sub(r"^[^A-Za-z0-9']+|[^A-Za-z0-9'-]+$", "", w).lower()


_HINGLISH_MARKERS = frozenset({
    "yaar", "bhai", "hai", "hain", "nahi", "kya", "kyun", "kyu", "kaise", "kahan",
    "mein", "main", "ye", "yeh", "woh", "wala", "wali", "wale", "samajh", "aaya",
    "aata", "aur", "matlab", "achha", "accha", "theek", "thik", "haan", "batao",
    "bata", "karna", "karte", "karo", "hota", "hoti", "hote", "sakta", "sakte",
    "lekin", "agar", "phir", "fir", "thoda", "zyada", "bahut", "sawaal", "jawaab",
    "kaunsa", "kaunsi", "kisko", "iska", "uska", "unki", "apna", "apni", "mera",
    "meri", "tera", "teri", "mujhe", "tujhe", "hum", "tum", "aap", "chahiye",
    "lagta", "raha", "rahi", "rahe", "gaya", "gayi", "gaye", "hua", "hui", "hue",
    "kuch", "sab", "bas", "abhi", "yahan", "wahan", "kyuki", "kyunki", "isliye",
    "dobara", "samjhao", "samjha", "dekho", "bolo", "suno", "bilkul", "shukriya",
})
_AMBIGUOUS_HINGLISH = frozenset({"aur", "hai", "main", "par", "bas", "kam", "fir", "hum"})


def is_hinglish(text: str) -> bool:
    """Detect whether text is code-mixed Hinglish (Devanagari or romanized Hindi markers)."""
    if not text:
        return False
    if re.search(r"[\u0900-\u097F]", text):
        return True
    toks = re.findall(r"[A-Za-z']+", text.lower())
    if not toks:
        return False
    hits = [t for t in toks if t in _HINGLISH_MARKERS]
    if len(hits) >= 2:
        return True
    if len(hits) == 1 and (len(toks) == 1 or hits[0] not in _AMBIGUOUS_HINGLISH):
        return True
    return False


def compute_signals(
    words: list[dict],
    *,
    text: str = "",
    teacher_stopped_at: float | None = None,
    first_speech_at: float | None = None,
    duration_s: float | None = None,
) -> dict:
    """Compute pause_before_s, fillers, restarts, words_per_min, and duration_s."""
    toks = [str(w.get("w", "")) for w in words if str(w.get("w", "")).strip()]
    if not toks and text:
        toks = [t for t in text.split() if t.strip()]

    fillers = 0
    restarts = 0
    prev_raw = ""
    prev_norm = ""
    for raw in toks:
        norm = _norm_word(raw)
        base = norm.rstrip("-")
        if base in FILLERS:
            fillers += 1
        if prev_norm:
            prev_base = prev_norm.rstrip("-")
            is_hyph_restart = prev_raw.rstrip().endswith("-") and bool(prev_base) and base.startswith(prev_base)
            is_exact_repeat = bool(base) and base == prev_base and base not in {"very", "no", "ha"}
            if is_hyph_restart or is_exact_repeat:
                restarts += 1
        prev_raw = raw
        prev_norm = norm

    if duration_s is None:
        if len(words) >= 2:
            duration_s = max(0.0, float(words[-1].get("end", 0.0)) - float(words[0].get("start", 0.0)))
        elif len(words) == 1:
            duration_s = max(0.1, float(words[0].get("end", 0.1)) - float(words[0].get("start", 0.0)))
        else:
            duration_s = 0.0
    duration_s = round(max(0.0, float(duration_s)), 2)

    if teacher_stopped_at is not None and first_speech_at is not None:
        pause_before_s = round(max(0.0, float(first_speech_at) - float(teacher_stopped_at)), 2)
    else:
        pause_before_s = 0.0

    wpm = int(round((len(toks) / duration_s) * 60)) if duration_s >= 0.05 and toks else 0
    return {
        "pause_before_s": pause_before_s,
        "fillers": fillers,
        "restarts": restarts,
        "words_per_min": wpm,
        "duration_s": duration_s,
    }


def format_signals_prefix(signals: dict) -> str:
    """Short prefix line giving the teacher the student's speaking signals."""
    parts: list[str] = []
    pause = float(signals.get("pause_before_s") or 0.0)
    fillers = int(signals.get("fillers") or 0)
    restarts = int(signals.get("restarts") or 0)
    wpm = int(signals.get("words_per_min") or 0)

    if pause >= 1.2:
        parts.append(f"paused {pause:.1f} s before answering")
    if fillers >= 1:
        parts.append(f"{fillers} filler{'s' if fillers != 1 else ''}")
    if restarts >= 1:
        parts.append(f"{restarts} restart{'s' if restarts != 1 else ''}")
    unsure = pause >= 2.0 or fillers >= 2 or restarts >= 2 or (0 < wpm < 95)
    if unsure:
        parts.append("sounded unsure")
    elif wpm > 170:
        parts.append("spoke fast")
    if not parts:
        return "(spoken)"
    return "(spoken; " + ", ".join(parts) + ")"


def is_turn_complete(
    text: str,
    silence_ms: float,
    *,
    min_silence_ms: float = 700.0,
    max_wait_ms: float = 2000.0,
) -> bool:
    """Semantic end-of-turn heuristic (~700 ms silence + clause completeness, 2 s cap)."""
    s = (text or "").strip()
    if not s:
        return False
    if silence_ms >= max_wait_ms:
        return True
    if silence_ms < min_silence_ms:
        return False
    if re.search(r"(\.\.\.|[,;:\-—–])$", s):
        return False
    if s.endswith(("?", "!")):
        return True
    if s.endswith("."):
        last_tok = s.split()[-1].lower()
        if last_tok not in ABBREVIATIONS:
            return True
    tokens = [_norm_word(t).rstrip("-") for t in s.split()]
    tokens = [t for t in tokens if t]
    if not tokens:
        return False
    if tokens[-1] in DANGLING_WORDS:
        return False
    if " ".join(tokens) in STANDALONE_REPLIES or (len(tokens) <= 2 and re.fullmatch(r"[-+]?\d+(?:\.\d+)?", tokens[-1])):
        return True
    if len(tokens) >= 3:
        return True
    return silence_ms >= 1200.0


def estimate_word_timings(text: str, duration_s: float) -> list[dict]:
    """Estimate per-word timestamps proportionally to character lengths."""
    words = [w for w in text.split() if w.strip()]
    if not words or duration_s <= 0:
        return []
    weights = [max(1, len(re.sub(r"[^A-Za-z0-9]", "", w))) + 0.5 for w in words]
    total = sum(weights)
    t = 0.0
    out: list[dict] = []
    for w, wt in zip(words, weights):
        dt = duration_s * (wt / total)
        out.append({"w": w, "start": round(t, 2), "end": round(t + dt, 2)})
        t += dt
    return out


# ---------------- Chapter context vocabulary extraction ----------------

_TERM_STOP_WORDS = frozenset({
    "the", "and", "for", "with", "that", "this", "from", "into", "over", "under",
    "between", "when", "where", "which", "what", "how", "why", "who", "all", "any",
    "are", "was", "were", "have", "has", "had", "not", "but", "can", "will", "may",
    "let", "see", "use", "using", "used", "find", "show", "give", "given", "take",
    "page", "note", "notes", "example", "examples", "solution", "solutions", "answer",
    "question", "questions", "exercise", "exercises", "section", "chapter", "table",
    "figure", "fig", "step", "steps", "part", "case", "type", "types", "rule", "rules",
    "method", "concept", "concepts", "topic", "topics", "class", "classes", "level",
    "problem", "problems", "practice", "test", "quiz", "revision", "summary", "review",
    "vidyamandir", "allen", "resonance", "pw", "arjuna", "lakshya", "yakeen", "module",
    "jee", "main", "advanced", "neet", "ncert", "board", "illustration", "illustrations",
    "unit", "units", "value", "values", "time", "rate", "total", "number", "numbers",
    "system", "state", "states", "change", "effect", "relation", "equation", "formula",
    "law", "principle", "constant", "temperature", "pressure", "volume", "heat", "work",
    "gas", "gases", "solid", "liquid", "phase", "pure", "only", "also", "then", "thus",
    "here", "there", "such", "some", "more", "most", "both", "each", "very", "much",
    "first", "second", "third", "final", "initial", "left", "right", "forward", "reverse",
    "above", "below", "same", "new", "old", "high", "low", "true", "false", "since",
    "online support", "self study course", "tutorial sheet", "pattern booster",
    "Rightarrow", "rightarrow", "leftarrow", "workbook", "sheet", "booster",
    "online", "support", "course", "study", "self", "tutorial", "pattern",
})

_SUB_MAP = str.maketrans("₀₁₂₃₄₅₆₇₈₉", "0123456789")
_LATEX_TEXT_CMD_RE = re.compile(r"\\(?:text|mathrm|mathbf|operatorname)\{([^{}]+)\}")
_INLINE_PAREN_MATH_RE = re.compile(r"\\\((.+?)\\\)|\$([^$\n]+)\$")
_SYMBOL_TOKEN_RE = re.compile(r"\b([KQp]\s*[_]?\s*(?:eq|sp|c|p|x|a|b|w))\b")
_CHEM_FORMULA_RE = re.compile(r"\b((?:[A-Z][a-z]?\d*){2,})\b")
_SIMPLE_CHEM_RE = re.compile(r"\b([A-Z]\d)\b")
_CAP_PHRASE_RE = re.compile(r"\b([A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+){0,2})\b")
_MATH_SYM_RE = re.compile(
    r"\b(?:delta n g|delta n|delta [GHS]|alpha|beta|gamma|theta|lambda|omega|"
    r"Keq|Ksp|pKa|pKb|pH|Kc|Kp|Kx|Qc|Qp|Ka|Kb|Kw|"
    r"(?:[A-Z][a-z]?\d*)*(?:[A-Z][a-z]?\d+)+(?:[A-Z][a-z]?\d*)*)\b"
)


def _normalize_extracted_symbol(raw: str) -> str:
    s = raw.translate(_SUB_MAP)
    s = _LATEX_TEXT_CMD_RE.sub(r"\1", s)
    s = re.sub(r"\\Delta\s*n\s*_?\s*\{?\s*g\s*\}?", "delta n g", s)
    s = re.sub(r"\\Delta\s*n", "delta n", s)
    s = re.sub(r"\\Delta\s*([GHS])", r"delta \1", s)
    s = re.sub(r"\\(alpha|beta|gamma|theta|lambda|omega|sigma|pi|mu|rho|tau|phi)", r"\1", s)
    s = re.sub(r"([KQp])_\{?([a-zA-Z]{1,2})\}?", r"\1\2", s)
    s = re.sub(r"([A-Za-z])_\{?(\d+)\}?", r"\1\2", s)
    # Strip leading stoichiometric coefficient attached to formulas (e.g. 2NH3 -> 2 NH3)
    s = re.sub(r"(?<![A-Za-z0-9])\d+([A-Z])", r" \1", s)
    s = s.replace("{", "").replace("}", "").replace("\\", " ")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def extract_chapter_terms(
    doc_id: int,
    *,
    db_path: Path | None = None,
    max_terms: int = 45,
) -> list[str]:
    """Extract chapter vocabulary for STT context biasing.

    Sources (in priority order):
    1. Formula symbols & chemical species from concepts/pages (Kc, Kp, Qc, NH3, N2O4, delta n g, ...)
    2. Concept map names & key sub-phrases (`SELECT name FROM concepts WHERE doc_id=?`)
    3. Frequent capitalized / technical terms in module page text (`coalesce(clean, text)`)
    """
    import sqlite3
    from collections import Counter

    if doc_id is None:
        return []
    path = Path(db_path) if db_path is not None else library.DB_PATH
    if not path.exists():
        return []

    try:
        con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
        con.row_factory = sqlite3.Row
    except Exception:
        return []

    try:
        concept_rows = con.execute(
            "SELECT name FROM concepts WHERE doc_id=? ORDER BY idx",
            (int(doc_id),),
        ).fetchall()
        page_rows = con.execute(
            "SELECT coalesce(clean, text) AS txt FROM pages WHERE doc_id=? ORDER BY n LIMIT 40",
            (int(doc_id),),
        ).fetchall()
    except Exception:
        return []
    finally:
        con.close()

    concept_names = [str(r["name"] or "").strip() for r in concept_rows if r["name"]]
    page_texts = [str(r["txt"] or "") for r in page_rows if r["txt"]]
    joined_pages = "\n".join(page_texts)

    sym_counts: Counter[str] = Counter()
    phrase_counts: Counter[str] = Counter()
    word_counts: Counter[str] = Counter()

    # 1. Extract formula symbols & chemical formulas from inline math + text
    for m in _INLINE_PAREN_MATH_RE.finditer(joined_pages):
        expr = m.group(1) or m.group(2) or ""
        norm = _normalize_extracted_symbol(expr)
        for token in _MATH_SYM_RE.findall(norm):
            if len(token) <= 12 and not token.isdigit():
                # Skip single-letter digit fragments if obviously broken (like H3 inside NH3 already fixed)
                sym_counts[token] += 1

    # Also scan plain text for K_c / Kc / chem formulas
    norm_pages = joined_pages.translate(_SUB_MAP)
    for m in _SYMBOL_TOKEN_RE.finditer(norm_pages):
        tok = re.sub(r"[\s_]+", "", m.group(1))
        if tok.lower() in {"kc", "kp", "kx", "keq", "qc", "qp", "ka", "kb", "kw", "ksp", "ph"}:
            canon = {"keq": "Keq", "ksp": "Ksp", "ph": "pH"}.get(tok.lower(), tok[0].upper() + tok[1:].lower())
            sym_counts[canon] += 1

    for m in _CHEM_FORMULA_RE.finditer(norm_pages):
        tok = m.group(1)
        if any(ch.isdigit() for ch in tok) and len(tok) <= 8:
            sym_counts[tok] += 1

    # 2. Extract concept phrases (high priority — directly curated per chapter)
    concept_terms: list[str] = []
    for cname in concept_names:
        # Clean punctuation and split into compact sub-phrases
        clean = re.sub(r"[():;,]+", " | ", cname)
        for part in clean.split("|"):
            p = re.sub(r"\s+", " ", part).strip(" -.")
            # Strip leading conjunctions/prepositions/boilerplate ("and Keq" -> "Keq", "Relation Between Kp" -> "Kp")
            p = re.sub(r"^(?:and|or|of|the|for|in|with|relation between|effect of|introduction to)\s+", "", p, flags=re.IGNORECASE).strip()
            p = re.sub(r"\s+(?:and|or|of|the|for|in|with)$", "", p, flags=re.IGNORECASE).strip()
            if not p:
                continue
            words = p.split()
            if len(words) <= 4 and p.lower() not in _TERM_STOP_WORDS:
                # Skip tiny filler chunks like "T", "P", "of K"
                if len(p) >= 3 or p in {"Kc", "Kp", "Qc", "Kx", "Q", "K"}:
                    concept_terms.append(p)
            # Also pull individual capitalized / acronym words from long concept names
            for w in words:
                wc = w.strip(".,;:()[]{}\"'")
                if not wc or wc.lower() in _TERM_STOP_WORDS:
                    continue
                if re.fullmatch(r"[A-Z]{2,5}", wc) or (len(wc) >= 4 and wc[0].isupper()):
                    phrase_counts[wc] += 3

    # 3. Frequent capitalized technical phrases from pages (e.g. "Le Chatelier", "Haber", "Van't Hoff")
    for m in _CAP_PHRASE_RE.finditer(joined_pages):
        ph = m.group(1).replace("’", "'").replace("‘", "'").strip()
        toks = ph.split()
        # Trim leading/trailing stop words
        while toks and toks[0].lower() in _TERM_STOP_WORDS:
            toks.pop(0)
        while toks and toks[-1].lower() in _TERM_STOP_WORDS:
            toks.pop()
        if not toks or len(toks) > 3:
            continue
        ph = " ".join(toks)
        if len(ph) < 4 or ph.lower() in _TERM_STOP_WORDS:
            continue
        if len(toks) >= 2:
            phrase_counts[ph] += 1
        else:
            word_counts[ph] += 1

    # Assemble deduplicated ordered list: symbols -> key concepts -> frequent technical terms
    out: list[str] = []
    seen: set[str] = set()

    def _add(term: str) -> None:
        t = re.sub(r"\s+", " ", term).strip(" ,;:.()[]{}\"'_-")
        if not t or len(t) > 40:
            return
        k = t.lower()
        if k in seen or k in _TERM_STOP_WORDS:
            return
        if re.fullmatch(r"\d+(?:\.\d+)?", t):
            return
        if re.fullmatch(r"(?:right|left|up|down)?arrow", k):
            return
        if any(bad in k for bad in ("online support", "self study", "tutorial sheet", "pattern booster", "workbook")):
            return
        seen.add(k)
        out.append(t)

    # Interleave: top formula/chemical symbols -> named concept phrases -> remaining symbols -> frequent terms
    # Ensures both key symbols (Kc, Kp, NH3, N2O4) AND named principles (Le Chatelier, van't Hoff, ICE)
    # appear in the compact top-16 Whisper prompt.
    sym_ranked = [sym for sym, cnt in sym_counts.most_common(20) if cnt >= 1]
    # Prefer equilibrium constants (Kc, Kp, Qc, Keq, etc.) and multi-element compounds ahead of single diatomics
    sym_ranked.sort(key=lambda s: (
        0 if (s in {"Kc", "Kp", "Qc", "Qp", "Kx", "Keq", "Ksp", "Ka", "Kb", "Kw", "pH", "pKa", "pKb", "delta n g", "delta n", "alpha"}) else
        (1 if len(s) >= 3 else 2),
        -sym_counts[s],
    ))

    # Prioritize concept phrases with proper names/apostrophes/acronyms (Le Chatelier, Van't Hoff, ICE, Gibbs)
    def _concept_priority(ct: str) -> tuple[int, int]:
        has_apos = 0 if ("'" in ct or "’" in ct) else 1
        has_acro = 0 if re.search(r"\b[A-Z]{2,5}\b", ct) else 1
        return (min(has_apos, has_acro), len(ct.split()))

    concept_terms_ranked = sorted(dict.fromkeys(concept_terms), key=_concept_priority)

    # Top priority symbols (up to 6)
    for sym in sym_ranked[:6]:
        _add(sym)

    # Distinctive named concept phrases (up to 10 more -> 16 total)
    for ct in concept_terms_ranked:
        _add(ct)
        if len(out) >= min(max_terms, 16):
            break

    # Remaining symbols
    for sym in sym_ranked[6:]:
        _add(sym)
        if len(out) >= max_terms:
            return out

    # Any remaining concept phrases
    for ct in concept_terms:
        _add(ct)
        if len(out) >= max_terms:
            return out

    # Frequent multi-word technical phrases
    for ph, cnt in phrase_counts.most_common(25):
        if cnt >= 2:
            _add(ph)
            if len(out) >= max_terms:
                return out

    # Frequent single capitalized words
    for w, cnt in word_counts.most_common(25):
        if cnt >= 4:
            _add(w)
            if len(out) >= max_terms:
                return out

    return out[:max_terms]


# ---------------- Voice process lifecycle manager ----------------

class VoiceProcessError(RuntimeError):
    pass


class VoiceManager:
    """Starts `voice/server.py` on demand and stops it after 5 minutes with no live session."""

    def __init__(self) -> None:
        self._proc: subprocess.Popen | None = None
        self._lock = asyncio.Lock()
        self._active_sessions = 0
        self._idle_task: asyncio.Task | None = None
        self._backchannel_cache: dict[tuple[str, str], list[dict]] = {}
        self._last_bc: dict[str, int] = {}

    def _external_url(self) -> bool:
        return bool(os.environ.get("JEE_VOICE_URL"))

    async def health(self) -> dict | None:
        try:
            async with httpx.AsyncClient(timeout=2.0) as client:
                r = await client.get(f"{VOICE_BASE_URL}/health")
                if r.status_code == 200:
                    return r.json()
        except Exception:
            return None
        return None

    async def ensure_started(self) -> dict:
        async with self._lock:
            h = await self.health()
            if h and h.get("ready"):
                return h
            if not self._external_url():
                if self._proc is None or self._proc.poll() is not None:
                    if not VOICE_PYTHON.exists():
                        raise VoiceProcessError(
                            "Local voice engine is not installed yet. Run `./voice/setup.sh` once to set up voice/.venv and download models."
                        )
                    if not VOICE_SERVER.exists():
                        raise VoiceProcessError("voice/server.py is missing. Run `./voice/setup.sh` or check your checkout.")
                    self._proc = subprocess.Popen(
                        [str(VOICE_PYTHON), str(VOICE_SERVER), "--host", VOICE_HOST, "--port", str(VOICE_PORT)],
                        cwd=str(VOICE_DIR),
                        stdout=subprocess.DEVNULL,
                        stderr=open(library.DATA / "voice-server.log", "ab"),
                        start_new_session=True,
                    )
            deadline = time.monotonic() + 180.0
            while time.monotonic() < deadline:
                if self._proc is not None and self._proc.poll() is not None:
                    raise VoiceProcessError(
                        "Voice server exited while loading models. Check data/voice-server.log for details."
                    )
                h = await self.health()
                if h and h.get("ready"):
                    return h
                await asyncio.sleep(0.35)
            raise VoiceProcessError("Voice server took too long to load models.")

    def session_opened(self) -> None:
        self._active_sessions += 1
        if self._idle_task and not self._idle_task.done():
            self._idle_task.cancel()
            self._idle_task = None

    def session_closed(self) -> None:
        self._active_sessions = max(0, self._active_sessions - 1)
        if self._active_sessions == 0 and not self._external_url():
            try:
                loop = asyncio.get_running_loop()
                self._idle_task = loop.create_task(self._idle_shutdown())
            except RuntimeError:
                pass

    async def _idle_shutdown(self) -> None:
        try:
            await asyncio.sleep(IDLE_SHUTDOWN_S)
            if self._active_sessions == 0:
                await self.stop()
        except asyncio.CancelledError:
            pass

    async def stop(self) -> None:
        async with self._lock:
            if self._proc is not None and self._proc.poll() is None:
                try:
                    os.killpg(self._proc.pid, signal.SIGTERM)
                except Exception:
                    self._proc.terminate()
                try:
                    await asyncio.to_thread(self._proc.wait, 5)
                except Exception:
                    try:
                        os.killpg(self._proc.pid, signal.SIGKILL)
                    except Exception:
                        self._proc.kill()
            self._proc = None

    async def synthesize(self, text: str, *, model: str | None = None, voice: str | None = None, rate: float = 1.0) -> dict:
        async with httpx.AsyncClient(timeout=30.0) as client:
            r = await client.post(
                f"{VOICE_BASE_URL}/tts",
                json={"text": text, "model": model, "voice": voice, "rate": rate},
            )
            r.raise_for_status()
            return r.json()

    async def get_backchannel(self, *, session_key: str, model: str, voice: str, rate: float = 1.0) -> dict | None:
        cache_key = (model, voice)
        clips = self._backchannel_cache.get(cache_key)
        if not clips:
            clips = []
            for phrase in BACKCHANNEL_PHRASES:
                try:
                    res = await self.synthesize(phrase, model=model, voice=voice, rate=rate)
                    if res.get("audio"):
                        clips.append({
                            "text": phrase,
                            "audio": res["audio"],
                            "sampleRate": int(res.get("sampleRate", 24000)),
                        })
                except Exception as e:
                    log.warning("backchannel synthesis failed for %r: %s", phrase, e)
            if clips:
                self._backchannel_cache[cache_key] = clips
        if not clips:
            return None
        last = self._last_bc.get(session_key, -1)
        choices = [i for i in range(len(clips)) if i != last] or [0]
        pick = random.choice(choices)
        self._last_bc[session_key] = pick
        return clips[pick]

    def status(self) -> dict:
        running = self._proc is not None and self._proc.poll() is None
        return {
            "installed": VOICE_PYTHON.exists(),
            "running": running,
            "active_sessions": self._active_sessions,
            "idle_shutdown_s": IDLE_SHUTDOWN_S,
            "url": VOICE_BASE_URL,
        }


manager = VoiceManager()


# ---------------- WebSocket session ----------------

@dataclass
class _SessionState:
    voice: str | None = None
    tts: str | None = None
    rate: float = 1.0
    muted: bool = False
    state: str = "loading"
    teacher_stopped_at: float | None = None
    turn_task: asyncio.Task | None = None
    turn_id: int = 0
    next_say_id: int = 1
    barge_in_since: float | None = None
    playback_until: float = 0.0
    playback_timer: asyncio.Task | None = None
    spoken_texts: collections.deque[str] = field(default_factory=lambda: collections.deque(maxlen=8))
    extra_models: list[dict] = field(default_factory=list)


async def handle_voice_live(
    ws: WebSocket,
    doc_id: int,
    *,
    voice_mgr: VoiceManager | None = None,
    stt_ws_url: str | None = None,
) -> None:
    """Handle one `/api/voice/live?doc=<id>` WebSocket session."""
    await ws.accept()
    # Open the teacher's Gemini session now, while the voice models load: the first answer starts ~4 s sooner.
    asyncio.get_running_loop().create_task(llm.prewarm())
    vm = voice_mgr or manager
    st = _SessionState()
    send_lock = asyncio.Lock()
    session_key = f"{id(ws)}"
    closed = asyncio.Event()
    stt_ws_holder: dict[str, Any] = {"ws": None}

    async def send_json(payload: dict) -> None:
        if closed.is_set():
            return
        async with send_lock:
            try:
                await ws.send_text(json.dumps(payload))
            except Exception:
                closed.set()

    def is_playback_active() -> bool:
        return st.state == "speaking" or time.monotonic() < st.playback_until

    def cancel_playback_timer() -> None:
        pt = st.playback_timer
        if pt and not pt.done():
            pt.cancel()
        st.playback_timer = None

    def schedule_playback_end_timer(my_turn: int) -> None:
        cancel_playback_timer()
        remaining = st.playback_until - time.monotonic()
        if remaining <= 0.0:
            return

        async def _expire() -> None:
            try:
                await asyncio.sleep(remaining + 0.15)
                if closed.is_set() or my_turn != st.turn_id:
                    return
                if st.turn_task is None or st.turn_task.done():
                    st.playback_until = 0.0
                    st.barge_in_since = None
                    st.teacher_stopped_at = time.monotonic()
                    await set_state("listening")
            except asyncio.CancelledError:
                pass

        st.playback_timer = asyncio.create_task(_expire())

    async def set_state(new_state: str) -> None:
        st.state = new_state
        await send_json({"type": "state", "state": new_state})

    async def cancel_turn(*, send_stopped: bool = True) -> None:
        cancel_playback_timer()
        stopped_turn_id = st.turn_id
        t = st.turn_task
        if t and not t.done():
            t.cancel()
            try:
                await t
            except (asyncio.CancelledError, Exception):
                pass
        st.turn_task = None
        st.barge_in_since = None
        st.playback_until = 0.0
        if send_stopped:
            st.teacher_stopped_at = time.monotonic()
            await send_json({"type": "stopped", "turn_id": stopped_turn_id})
            await set_state("listening")

    async def run_teacher_turn(user_text: str, signals: dict | None = None) -> None:
        st.turn_id += 1
        my_turn = st.turn_id
        cancel_playback_timer()
        st.playback_until = 0.0
        st.spoken_texts.clear()
        full_raw = ""
        saved_by_teacher = False
        splitter = StreamingSentenceSplitter()
        say_queue: asyncio.Queue[dict | None] = asyncio.Queue()

        # Keep the configured English TTS voice; never auto-switch voices on Hinglish input.
        turn_voice = st.voice

        await set_state("thinking")

        # Backchannels ("Okay.", "Right, so...") are off by default: the student found them repetitive filler.
        if BACKCHANNELS and st.tts and turn_voice:
            bc = await vm.get_backchannel(session_key=session_key, model=st.tts, voice=turn_voice, rate=st.rate)
            if bc and my_turn == st.turn_id:
                await send_json({
                    "type": "backchannel",
                    "audio": bc["audio"],
                    "sampleRate": bc["sampleRate"],
                    "voice": turn_voice,
                })

        async def synth_worker() -> None:
            sent_speaking = False
            while True:
                item = await say_queue.get()
                if item is None:
                    break
                if my_turn != st.turn_id:
                    break
                cues = item.get("cues") or []
                text = (item.get("text") or "").strip()
                if not text or not re.search(r"[A-Za-z0-9\u0900-\u097F]", text):
                    for c in cues:
                        await send_json({"type": "cue", "kind": c["kind"], "arg": c["arg"], "turn_id": my_turn})
                    continue
                if not sent_speaking:
                    sent_speaking = True
                    await set_state("speaking")
                for c in cues:
                    await send_json({"type": "cue", "kind": c["kind"], "arg": c["arg"], "turn_id": my_turn})
                try:
                    res = await vm.synthesize(text, model=st.tts, voice=turn_voice, rate=st.rate)
                except asyncio.CancelledError:
                    raise
                except Exception as e:
                    log.warning("TTS synthesis failed: %s", e)
                    await send_json({"type": "error", "message": f"Speech synthesis failed: {e}"})
                    continue
                if my_turn != st.turn_id:
                    break
                audio_b64 = res.get("audio", "")
                sr = int(res.get("sampleRate", 24000))
                dur = float(res.get("duration_s") or 0.0)
                if dur <= 0 and audio_b64:
                    dur = (len(base64.b64decode(audio_b64)) / 2) / max(1, sr)
                words = res.get("words")
                if not words:
                    words = estimate_word_timings(text, dur)
                st.spoken_texts.append(text)
                if dur > 0:
                    st.playback_until = max(time.monotonic(), st.playback_until) + dur
                say_id = st.next_say_id
                st.next_say_id += 1
                await send_json({
                    "type": "say",
                    "id": say_id,
                    "turn_id": my_turn,
                    "text": text,
                    "audio": audio_b64,
                    "sampleRate": sr,
                    "words": words,
                    "voice": res.get("voice") or turn_voice,
                })

        worker_task = asyncio.create_task(synth_worker())
        msg_for_teacher = user_text
        if signals:
            msg_for_teacher = f"{format_signals_prefix(signals)}\n{user_text}"

        try:
            async for ev in teacher.turn(doc_id, msg_for_teacher, stage_mode=True, voice_mode=True):
                if my_turn != st.turn_id:
                    break
                t = ev.get("t")
                if t == "delta":
                    delta = ev.get("text", "")
                    if delta:
                        full_raw += delta
                        await send_json({"type": "teacher_text", "delta": delta, "turn_id": my_turn})
                        for unit in splitter.feed(delta):
                            await say_queue.put(unit)
                elif t == "meta":
                    saved_by_teacher = True
                elif t == "done":
                    saved_by_teacher = True
                    break

            for unit in splitter.flush():
                await say_queue.put(unit)
            await say_queue.put(None)
            await worker_task
            if my_turn == st.turn_id:
                await send_json({"type": "turn_end", "turn_id": my_turn})
                if st.playback_until > time.monotonic():
                    # Audio clips are still playing in the browser: stay in speaking/echo-protection
                    # until client sends playback_end (or fallback timer expires).
                    schedule_playback_end_timer(my_turn)
                else:
                    st.teacher_stopped_at = time.monotonic()
                    await set_state("listening")
        except asyncio.CancelledError:
            # Preserve partial tutor reply in chat history on barge-in
            if full_raw.strip() and not saved_by_teacher:
                try:
                    con = teacher.db()
                    con.execute(
                        "INSERT INTO messages(doc_id,role,text,kind) VALUES(?,?,?,?)",
                        (doc_id, "tutor", fmt.clean(full_raw), "turn"),
                    )
                    con.commit()
                except Exception as e:
                    log.warning("failed to save partial voice turn: %s", e)
            raise
        except llm.LLMError as e:
            await send_json({"type": "error", "message": str(e)})
            await set_state("listening")
        except Exception as e:
            log.exception("voice live teacher turn failed")
            await send_json({"type": "error", "message": f"Teacher turn failed: {e}"})
            await set_state("listening")
        finally:
            if not worker_task.done():
                worker_task.cancel()
            try:
                await worker_task
            except (asyncio.CancelledError, Exception):
                pass

    async def start_turn(user_text: str, signals: dict | None = None) -> None:
        text = (user_text or "").strip()
        if not text:
            return
        if st.turn_task and not st.turn_task.done():
            await cancel_turn(send_stopped=False)
        st.turn_task = asyncio.create_task(run_teacher_turn(text, signals))

    def apply_settings(msg: dict, info: dict | None = None) -> None:
        if msg.get("tts"):
            st.tts = str(msg["tts"])
        elif info and not st.tts:
            st.tts = info.get("tts")
        if msg.get("voice"):
            st.voice = str(msg["voice"])
        elif info and not st.voice:
            voices = info.get("voices") or []
            if voices:
                st.voice = voices[0]["id"]
        if msg.get("rate") is not None:
            try:
                st.rate = max(0.6, min(2.0, float(msg["rate"])))
            except (TypeError, ValueError):
                pass

    async def stt_reader(stt_ws) -> None:
        try:
            async for raw in stt_ws:
                if closed.is_set():
                    break
                try:
                    ev = json.loads(raw)
                except json.JSONDecodeError:
                    continue
                et = ev.get("type")
                if et == "partial":
                    text = (ev.get("text") or "").strip()
                    if not text:
                        continue
                    playing = is_playback_active()
                    if playing and not st.muted:
                        if is_echo_transcript(text, st.spoken_texts):
                            log.debug("Ignoring echo partial during playback: %r", text)
                            continue
                        await send_json({"type": "partial", "text": text})
                        now = time.monotonic()
                        if st.barge_in_since is None:
                            st.barge_in_since = now
                        elif (now - st.barge_in_since) * 1000.0 >= BARGE_IN_MS:
                            await cancel_turn(send_stopped=True)
                    else:
                        st.barge_in_since = None
                        await send_json({"type": "partial", "text": text})
                elif et == "final":
                    text = (ev.get("text") or "").strip()
                    if not text:
                        continue
                    words = ev.get("words") or []
                    first_speech_at = ev.get("first_speech_at")
                    dur = ev.get("duration_s")
                    if is_playback_active():
                        if is_echo_transcript(text, st.spoken_texts):
                            log.info("Dropping echo final during playback: %r", text)
                            st.barge_in_since = None
                            continue
                        await cancel_turn(send_stopped=True)
                    signals = compute_signals(
                        words,
                        text=text,
                        teacher_stopped_at=st.teacher_stopped_at,
                        first_speech_at=first_speech_at,
                        duration_s=dur,
                    )
                    st.barge_in_since = None
                    await send_json({"type": "final", "text": text, "signals": signals})
                    await start_turn(text, signals)
                elif et == "vad":
                    # Track sustained speech timing for barge-in, but NEVER interrupt on raw VAD alone.
                    if ev.get("speaking") and is_playback_active() and not st.muted:
                        if st.barge_in_since is None:
                            st.barge_in_since = time.monotonic()
                    elif not ev.get("speaking"):
                        st.barge_in_since = None
                elif et == "error":
                    await send_json({"type": "error", "message": str(ev.get("message", "STT error"))})
        except asyncio.CancelledError:
            raise
        except Exception as e:
            log.warning("STT reader stopped: %s", e)

    async def send_stt_context(target_doc_id: int, lang_hint: str | None = None) -> None:
        stt_ws = stt_ws_holder["ws"]
        if stt_ws is None:
            return
        try:
            terms = await asyncio.to_thread(extract_chapter_terms, target_doc_id)
            await stt_ws.send(json.dumps({
                "type": "context",
                "terms": terms,
                "lang_hint": lang_hint,
            }))
        except Exception as e:
            log.debug("Failed to send STT context for doc %s: %s", target_doc_id, e)

    current_doc_id = doc_id
    current_lang_hint: str | None = None

    async def stt_supervisor(target_stt: str) -> None:
        """Keep the streaming STT WebSocket connected across transient drops (e.g. ping timeouts)."""
        attempt = 0
        while not closed.is_set():
            try:
                stt_ws = await websockets.connect(
                    target_stt,
                    max_size=None,
                    ping_interval=30,
                    ping_timeout=30,
                )
                stt_ws_holder["ws"] = stt_ws
                connected_at = time.monotonic()
                await send_stt_context(current_doc_id, current_lang_hint)
                await stt_reader(stt_ws)
                if time.monotonic() - connected_at >= 10.0:
                    attempt = 0  # it stayed up: a later drop starts the retry count afresh
            except asyncio.CancelledError:
                raise
            except Exception as e:
                log.warning("STT websocket connect/loop error (%s): %s", target_stt, e)
                if attempt == 0 and stt_ws_holder["ws"] is None:
                    # Initial connect failure: report immediately
                    await send_json({"type": "error", "message": f"Speech recognition unavailable: {e}"})
                    return
            finally:
                old_ws = stt_ws_holder["ws"]
                stt_ws_holder["ws"] = None
                if old_ws is not None:
                    try:
                        await old_ws.close()
                    except Exception:
                        pass
            if closed.is_set():
                return
            attempt += 1
            if attempt > 5:
                await send_json({"type": "error", "message": "Speech recognition disconnected. Tap End and Talk to retry."})
                return
            delay = min(4.0, 0.25 * (2 ** (attempt - 1)))
            log.info("Reconnecting STT websocket in %.2fs (attempt %d/5)...", delay, attempt)
            await asyncio.sleep(delay)

    vm.session_opened()
    stt_task: asyncio.Task | None = None
    try:
        await set_state("loading")
        try:
            info = await vm.ensure_started()
        except VoiceProcessError as e:
            await send_json({"type": "error", "message": str(e)})
            await ws.close(code=1011)
            return

        # Wait briefly for hello as the first message (optional fallback if client immediately streams)
        try:
            first_msg = await asyncio.wait_for(ws.receive(), timeout=2.0)
            if first_msg.get("type") == "websocket.disconnect":
                return
            if first_msg.get("text"):
                data = json.loads(first_msg["text"])
                if data.get("type") in ("hello", "settings"):
                    apply_settings(data, info)
        except asyncio.TimeoutError:
            apply_settings({}, info)

        apply_settings({}, info)
        await send_json({
            "type": "ready",
            "tts": st.tts or info.get("tts", ""),
            "voices": info.get("voices", []),
            "models": info.get("models", []),
        })
        st.teacher_stopped_at = time.monotonic()
        await set_state("listening")

        # Connect to voice server's streaming STT WebSocket with auto-reconnect
        target_stt = stt_ws_url or VOICE_WS_URL
        if target_stt:
            stt_task = asyncio.create_task(stt_supervisor(target_stt))

        # Main client receive loop
        while not closed.is_set():
            msg = await ws.receive()
            if msg.get("type") == "websocket.disconnect":
                break
            raw_bytes = msg.get("bytes")
            if raw_bytes is not None:
                if not st.muted and stt_ws_holder["ws"] is not None:
                    try:
                        await stt_ws_holder["ws"].send(raw_bytes)
                    except Exception:
                        pass
                continue
            raw_text = msg.get("text")
            if not raw_text:
                continue
            try:
                data = json.loads(raw_text)
            except json.JSONDecodeError:
                continue
            mt = data.get("type")
            if mt in ("hello", "settings"):
                apply_settings(data, info)
                # Re-send STT context if chapter or lang_hint changes mid-session
                ctx_changed = False
                if data.get("doc") is not None:
                    try:
                        new_doc = int(data["doc"])
                        if new_doc != current_doc_id:
                            current_doc_id = new_doc
                            ctx_changed = True
                    except (TypeError, ValueError):
                        pass
                if "lang_hint" in data and data.get("lang_hint") != current_lang_hint:
                    current_lang_hint = str(data["lang_hint"]).strip().lower() or None
                    ctx_changed = True
                if ctx_changed:
                    await send_stt_context(current_doc_id, current_lang_hint)
            elif mt == "mute":
                st.muted = bool(data.get("on"))
                if st.muted:
                    st.barge_in_since = None
                    if stt_ws_holder["ws"] is not None:
                        # During active teacher playback, discard any leaked echo buffer instead of finalizing it.
                        ctrl = {"type": "reset"} if is_playback_active() else {"type": "finalize"}
                        try:
                            await stt_ws_holder["ws"].send(json.dumps(ctrl))
                        except Exception:
                            pass
            elif mt == "playback_end":
                if data.get("turn_id") is not None and data.get("turn_id") != st.turn_id:
                    continue  # an older turn finished playing after a newer one began
                cancel_playback_timer()
                st.playback_until = 0.0
                st.barge_in_since = None
                if st.turn_task is None or st.turn_task.done():
                    st.teacher_stopped_at = time.monotonic()
                    await set_state("listening")
            elif mt == "interrupt":
                await cancel_turn(send_stopped=True)
            elif mt == "text":
                text = (data.get("text") or "").strip()
                if text:
                    await start_turn(text, None)
    except WebSocketDisconnect:
        pass
    finally:
        closed.set()
        cancel_playback_timer()
        if st.turn_task and not st.turn_task.done():
            st.turn_task.cancel()
            try:
                await st.turn_task
            except (asyncio.CancelledError, Exception):
                pass
        if stt_task and not stt_task.done():
            stt_task.cancel()
            try:
                await stt_task
            except (asyncio.CancelledError, Exception):
                pass
        if stt_ws_holder["ws"] is not None:
            try:
                await stt_ws_holder["ws"].close()
            except Exception:
                pass
        vm.session_closed()
