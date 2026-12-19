"""Context prompt builder for Whisper STT (chapter vocabulary + Hinglish style primer).

Whisper caps `initial_prompt` at ~224 tokens (half of the 448 decoder context).
We keep prompts strictly <= `max_tokens` (default 210) using the real Whisper
tokenizer when available, with a conservative fallback estimator otherwise.
"""
from __future__ import annotations

import re
from typing import Any, Iterable

# Short romanized-Hinglish primer: biases Whisper toward Latin script (not Devanagari)
# and common student spellings using natural sentence structure (avoids Title-Case/comma hallucinations).
HINGLISH_STYLE_PRIMER = (
    "Hinglish JEE tutor conversation in Roman script (English letters only): "
    "Yaar ye formula samajh nahi aaya, bhai mujhe batao kaise nikalte hain, "
    "mein aur ki power hai na? Haan samajh gaya, phir se batao, ruko thoda."
)

ENGLISH_STYLE_PRIMER = (
    "Indian English JEE tutor conversation with Chemistry, Physics, and Maths terms."
)

MAX_PROMPT_TOKENS = 210  # safe margin under Whisper's 224-token prompt limit
DEFAULT_MAX_TERMS = 16   # concise natural list beats dumping 45 Title-Cased phrases


def _estimate_tokens(text: str) -> int:
    """Conservative token count fallback when no Whisper tokenizer is attached."""
    if not text:
        return 0
    # Technical tokens & short Hinglish words split heavily under Whisper BPE (~3 chars/tok).
    char_est = int((len(text) + 2) / 3)
    word_est = int(len(text.split()) * 1.6) + 2
    return max(char_est, word_est)


def count_tokens(text: str, tokenizer: Any = None) -> int:
    if not text:
        return 0
    if tokenizer is not None:
        try:
            ids = tokenizer.encode(text, add_special_tokens=False)
            return len(ids)
        except TypeError:
            try:
                return len(tokenizer.encode(text))
            except Exception:
                pass
        except Exception:
            pass
    return _estimate_tokens(text)


def clean_terms(terms: Iterable[str] | None, *, max_len: int = 48) -> list[str]:
    """Normalize, filter, and deduplicate chapter vocabulary terms while preserving casing."""
    if not terms:
        return []
    seen: set[str] = set()
    out: list[str] = []
    for raw in terms:
        t = re.sub(r"\s+", " ", str(raw or "")).strip(" ,;:.()[]{}\"'")
        if not t or len(t) > max_len:
            continue
        # Skip pure numbers or single non-symbol junk
        if re.fullmatch(r"\d+(?:\.\d+)?", t):
            continue
        if len(t) == 1 and not t.isalpha():
            continue
        key = t.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(t)
    return out


def build_initial_prompt(
    terms: Iterable[str] | None = None,
    *,
    lang_hint: str | None = None,
    tokenizer: Any = None,
    max_tokens: int = MAX_PROMPT_TOKENS,
    max_terms: int = DEFAULT_MAX_TERMS,
    primer: str | None = None,
) -> str:
    """Build a Whisper `initial_prompt` capped at `max_tokens`.

    Combines the romanized-Hinglish style primer with a concise, deduplicated
    chapter vocabulary sentence. Keeping `max_terms` modest (~12-18) prevents
    Whisper from hallucinating comma-separated Title-Case lists.
    """
    hint = (lang_hint or "").strip().lower()
    if primer is not None:
        base = primer.strip()
    elif hint == "en":
        base = ENGLISH_STYLE_PRIMER
    else:
        base = HINGLISH_STYLE_PRIMER

    cleaned = clean_terms(terms)
    if not cleaned:
        return _truncate_to_tokens(base, tokenizer, max_tokens)

    # Start with primer (capped so terms still get budget)
    primer_budget = min(max_tokens, max(40, int(max_tokens * 0.50)))
    base = _truncate_to_tokens(base, tokenizer, primer_budget)

    prefix = f"{base} We are discussing " if base else "We are discussing "
    accepted: list[str] = []
    for term in cleaned:
        if len(accepted) >= max_terms:
            break
        candidate = prefix + ", ".join(accepted + [term]) + "."
        if count_tokens(candidate, tokenizer) <= max_tokens:
            accepted.append(term)
        else:
            if len(term) <= 6 and accepted:
                continue
            if len(accepted) >= 3:
                continue
            break

    if not accepted:
        return _truncate_to_tokens(base, tokenizer, max_tokens)
    return prefix + ", ".join(accepted) + "."


def _truncate_to_tokens(text: str, tokenizer: Any, max_tokens: int) -> str:
    if not text or max_tokens <= 0:
        return ""
    if count_tokens(text, tokenizer) <= max_tokens:
        return text
    words = text.split()
    lo, hi = 0, len(words)
    best = ""
    while lo <= hi:
        mid = (lo + hi) // 2
        cand = " ".join(words[:mid])
        if count_tokens(cand, tokenizer) <= max_tokens:
            best = cand
            lo = mid + 1
        else:
            hi = mid - 1
    return best
