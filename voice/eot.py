"""Lightweight end-of-turn (EoT) heuristic and speech signal computation.

Combines silence duration (~700 ms floor, ~2000 ms cap) with a fast semantic
completeness check so natural mid-sentence pauses don't cut the student off.
"""
from __future__ import annotations

import re

MIN_SILENCE_MS = 700
MAX_WAIT_MS = 2000
SHORT_UTTERANCE_SILENCE_MS = 1200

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

_NON_END_ABBR = frozenset({"e.g.", "i.e.", "vs.", "dr.", "mr.", "mrs.", "ms.", "prof.", "eq.", "fig."})


def _norm_word(w: str) -> str:
    return re.sub(r"^[^A-Za-z0-9']+|[^A-Za-z0-9'-]+$", "", w).lower()


def is_turn_complete(
    text: str,
    silence_ms: float,
    *,
    min_silence_ms: float = MIN_SILENCE_MS,
    max_wait_ms: float = MAX_WAIT_MS,
) -> bool:
    """Return True when the student has finished their spoken turn."""
    s = (text or "").strip()
    if not s:
        return False
    if silence_ms >= max_wait_ms:
        return True
    if silence_ms < min_silence_ms:
        return False

    # Explicit incomplete punctuation or trailing ellipsis/dash
    if re.search(r"(\.\.\.|[,;:\-—–])$", s):
        return False

    # Terminal punctuation (? ! or non-abbreviation .)
    if s.endswith(("?", "!")):
        return True
    if s.endswith("."):
        last_tok = s.split()[-1].lower()
        if last_tok not in _NON_END_ABBR:
            return True

    tokens = [_norm_word(t).rstrip("-") for t in s.split()]
    tokens = [t for t in tokens if t]
    if not tokens:
        return False

    last = tokens[-1]
    if last in DANGLING_WORDS:
        return False

    # Single/two-word quick answers like "yes", "got it", "okay"
    low_joined = " ".join(tokens)
    if low_joined in STANDALONE_REPLIES or (len(tokens) <= 2 and re.fullmatch(r"[-+]?\d+(?:\.\d+)?", last)):
        return True

    # Clause with >= 3 words ending in a non-dangling word
    if len(tokens) >= 3:
        return True

    # Very short unpunctuated fragment: wait a bit longer
    return silence_ms >= SHORT_UTTERANCE_SILENCE_MS


def compute_signals(
    words: list[dict],
    *,
    text: str = "",
    teacher_stopped_at: float | None = None,
    first_speech_at: float | None = None,
    duration_s: float | None = None,
) -> dict:
    """Compute conversational prosody/hesitation signals from word timestamps."""
    toks = [w.get("w", "") for w in words if (w.get("w") or "").strip()]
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
            is_prefix_restart = (
                bool(prev_base)
                and len(prev_base) <= 4
                and len(base) > len(prev_base)
                and base.startswith(prev_base)
                and prev_raw.rstrip().endswith("-")
            )
            if is_hyph_restart or is_exact_repeat or is_prefix_restart:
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
