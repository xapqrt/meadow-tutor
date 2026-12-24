"""Hinglish lexicon: a deterministic flavor layer for tutor narration.

Curated English -> Hinglish phrase and word swaps applied before narration
reaches TTS. It is deliberately a flavor layer, not translation: only
unambiguous tutor-narration words are mapped, phrases win over words, and
output is idempotent so already-Hinglish lines (the mock scripts) pass
through unchanged. Zero model calls, zero spend.
"""

from __future__ import annotations

import re

# Longer phrases first: they win over word swaps.
PHRASES = [
    (r"let'?s start", "chalo shuru karein"),
    (r"don'?t worry", "tension mat lo"),
    (r"well done", "shabaash"),
    (r"keep going", "chalte raho"),
    (r"take a break", "thoda break lo"),
]

# Whole-word swaps only (word-boundary regex), conservative by design:
# ambiguous words (right, left, like, do) stay English.
WORDS = {
    "understand": "samajh",
    "remember": "yaad rakho",
    "forget": "bhool jao",
    "revise": "dohrao",
    "practice": "abhyas",
    "focus": "dhyaan",
    "study": "padhai",
    "studying": "padhai",
    "mistake": "galti",
    "mistakes": "galtiyan",
    "question": "sawaal",
    "answer": "jawaab",
    "explain": "samjhao",
    "strong": "mazboot",
    "weak": "kamzor",
    "good": "badhiya",
    "great": "zabardast",
    "today": "aaj",
    "start": "shuru",
    "quick": "jaldi",
    "wrong": "galat",
}

_TOKENS = {
    "namaste", "chalo", "shuru", "karein", "aaj", "sawaal", "jawaab",
    "galti", "galtiyan", "yaad", "rakho", "samajh", "abhyas", "dhyaan",
    "padhai", "badhiya", "zabardast", "dohrao", "samjhao", "mazboot",
    "kamzor", "theek", "tension", "taiyaar", "bhool", "galat", "jaldi",
}


def _case(repl: str, original: str) -> str:
    if original[:1].isupper():
        return repl[0].upper() + repl[1:]
    return repl


def hinglishify(text: str) -> str:
    """Apply the lexicon; idempotent, so Hinglish input comes back unchanged."""
    if not text:
        return text
    out = text
    for pat, repl in PHRASES:
        out = re.sub(pat, lambda m: _case(repl, m.group(0)), out, flags=re.IGNORECASE)
    for word, repl in WORDS.items():
        out = re.sub(
            r"\b%s\b" % re.escape(word),
            lambda m, r=repl: _case(r, m.group(0)),
            out,
            flags=re.IGNORECASE,
        )
    return out


def is_hinglish(text: str, threshold: float = 0.2) -> bool:
    """Cheap heuristic: share of known Hinglish tokens among the words."""
    words = re.findall(r"[A-Za-z]+", (text or "").lower())
    if not words:
        return False
    hits = sum(1 for w in words if w in _TOKENS)
    return hits / len(words) >= threshold


def lexicon() -> dict:
    """The full map, for docs and future UI surfaces."""
    return {"phrases": [[p, r] for p, r in PHRASES], "words": dict(WORDS)}
