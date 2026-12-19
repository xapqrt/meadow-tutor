"""Hinglish + JEE low-confidence post-correction and romanization canonicalizer.

Design principles:
- NEVER "correct" a confident known word (only low-confidence words, or OOV words
  that are not ultra-confident, are candidates for single-word replacement).
- Spoken-symbol / multi-word JEE alias merges (e.g. "k c" -> "Kc",
  "le chatlier" -> "Le Chatelier") run via explicit alias table.
- Phonetic key + Damerau-Levenshtein candidates are ranked by:
  closeness * frequency * chapter-term boost (+ optional bigram bonus).
- Final output canonicalizes common Hinglish spelling variants to one consistent form.
"""
from __future__ import annotations

import math
import re
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable

LEXICON_DIR = Path(__file__).resolve().parent / "lexicon"

# Canonical romanized spelling map (excludes English homographs like "me", "to", "hi", "he").
CANONICAL_SPELLING: dict[str, str] = {
    "nahin": "nahi",
    "nhi": "nahi",
    "nai": "nahi",
    "men": "mein",
    "yeh": "ye",
    "yah": "ye",
    "woh": "wo",
    "wah": "wo",
    "vo": "wo",
    "kyu": "kyun",
    "kyo": "kyun",
    "kyuki": "kyunki",
    "fir": "phir",
    "thik": "theek",
    "accha": "achha",
    "acha": "achha",
    "samaj": "samajh",
    "kia": "kya",
    "sath": "saath",
    "jyada": "zyada",
    "bohot": "bahut",
    "bht": "bahut",
    "karen": "karein",
    "daalne": "dalne",
    "sawal": "sawaal",
    "jawab": "jawaab",
    "vaala": "wala",
    "vala": "wala",
    "vaali": "wali",
    "vali": "wali",
    "vaale": "wale",
    "vale": "wale",
    "ha": "haan",
    "toh": "to",
    "lechatelier": "Le Chatelier",
}

# Short/ambiguous words we should never aggressively replace via fuzzy matching
_PROTECTED_WORDS = frozenset({
    "a", "i", "q", "k", "p", "r", "t", "v", "n", "g", "h", "s", "x", "y", "z", "b", "c", "d",
    "is", "in", "on", "at", "to", "of", "by", "or", "an", "as", "be", "we", "he", "me", "my",
    "do", "go", "no", "so", "up", "us", "it", "if", "am", "are", "was", "the", "and", "for",
    "not", "you", "all", "can", "had", "has", "her", "him", "his", "how", "its", "let", "may",
    "new", "now", "old", "one", "two", "our", "out", "put", "see", "she", "too", "use", "way",
    "who", "yes", "yet", "get", "did", "set", "run",
    "ye", "wo", "se", "pe", "ke", "ka", "ki", "ko", "ne", "na", "hi", "ho", "de", "lo", "le",
    "ab", "ek", "ya", "jo", "to", "par", "aur", "bhi", "bas", "kam", "hai", "hain", "kya",
    "nahi", "haan", "mein", "main", "hum", "tum", "aap", "kar", "gaya", "aaya", "naya", "nayi",
    "naye", "kuch", "sab", "ruko", "bolo", "bata", "batao",
    "kc", "kp", "kx", "qc", "qp", "keq", "rt", "ph", "ka", "kb", "kw", "pka", "pkb", "ksp",
    "nh3", "n2o4", "no2", "co2", "so2", "so3", "h2o", "pcl5", "pcl3", "n2", "h2", "o2", "caco3",
})

# Spoken-number words for chemical formula alias normalization
_NUM_WORDS = {
    "zero": "0", "one": "1", "two": "2", "three": "3", "four": "4",
    "five": "5", "six": "6", "seven": "7", "eight": "8", "nine": "9",
}

_PUNCT_EDGE_RE = re.compile(r"^([^A-Za-z0-9']*)(.*?)([^A-Za-z0-9']*)$")
_MULTI_SPACE_RE = re.compile(r"\s+")


def phonetic_key(word: str) -> str:
    """Compute a Hinglish-aware phonetic key for fuzzy matching.

    Normalizations:
    - aa->a, ee->i, oo->u, ai/ey->e, au/aw->o
    - w->v, z->j, q->k, c->k (keeping 'ch'), ph->f
    - aspiration collapse: kh->k, gh->g, th->t, dh->d, bh->b, jh->j, chh->ch, sh->s
    - collapse repeated letters
    - drop trailing 'n'/'h' on longer keys (len >= 4)
    """
    s = re.sub(r"[^a-z0-9]", "", (word or "").lower())
    if not s:
        return ""
    if s.isdigit():
        return s

    # Order matters: multi-char digraphs first
    s = s.replace("chh", "ch")
    s = s.replace("ph", "f")
    s = s.replace("sh", "s")
    s = s.replace("kh", "k").replace("gh", "g")
    s = s.replace("th", "t").replace("dh", "d")
    s = s.replace("bh", "b").replace("jh", "j")

    # Vowels & consonant equivalences
    s = s.replace("aa", "a").replace("ee", "i").replace("oo", "u")
    s = s.replace("ai", "e").replace("ey", "e").replace("au", "o").replace("aw", "o")
    s = s.replace("w", "v").replace("z", "j").replace("q", "k")
    # 'c' -> 'k' except inside 'ch'
    s = re.sub(r"c(?!h)", "k", s)
    # Collapse 'y' after vowel or double consonants
    s = re.sub(r"([a-z0-9])\1+", r"\1", s)
    # Drop final 'n' or 'h' on words long enough (e.g. nahin->nahi, samajh->samaj)
    while len(s) >= 4 and s[-1] in ("n", "h"):
        s = s[:-1]
    return s


def damerau_levenshtein(a: str, b: str) -> int:
    """Optimal string alignment distance (handles adjacent transpositions)."""
    if a == b:
        return 0
    la, lb = len(a), len(b)
    if la == 0:
        return lb
    if lb == 0:
        return la
    if abs(la - lb) > 4:
        return abs(la - lb)
    dp = [[0] * (lb + 1) for _ in range(la + 1)]
    for i in range(la + 1):
        dp[i][0] = i
    for j in range(lb + 1):
        dp[0][j] = j
    for i in range(1, la + 1):
        ai = a[i - 1]
        for j in range(1, lb + 1):
            bj = b[j - 1]
            cost = 0 if ai == bj else 1
            best = min(
                dp[i - 1][j] + 1,
                dp[i][j - 1] + 1,
                dp[i - 1][j - 1] + cost,
            )
            if i > 1 and j > 1 and ai == b[j - 2] and a[i - 2] == bj:
                best = min(best, dp[i - 2][j - 2] + 1)
            dp[i][j] = best
    return dp[la][lb]


def _split_punct(token: str) -> tuple[str, str, str]:
    m = _PUNCT_EDGE_RE.match(token)
    if not m:
        return "", token, ""
    return m.group(1), m.group(2), m.group(3)


def _match_case(src: str, target: str) -> str:
    if not src or not target:
        return target
    # If target already has mixed/upper casing (e.g. "Kc", "NH3", "Le Chatelier"), keep it.
    if any(ch.isupper() for ch in target):
        return target
    if src[0].isupper():
        return target[0].upper() + target[1:]
    return target


def canonicalize_word(word: str) -> str:
    """Canonicalize a single romanized Hinglish word while preserving punctuation/case."""
    lead, core, trail = _split_punct(word)
    if not core:
        return word
    low = core.lower()
    if low in CANONICAL_SPELLING:
        return lead + _match_case(core, CANONICAL_SPELLING[low]) + trail
    return word


def canonicalize_text(text: str) -> str:
    """Canonicalize common romanized Hinglish spellings across a sentence."""
    if not text:
        return text
    toks = text.split()
    return " ".join(canonicalize_word(t) for t in toks)


@dataclass
class WordCorrection:
    original: str
    corrected: str
    reason: str
    prob: float | None = None


@dataclass
class LexiconEntry:
    display: str
    low: str
    zipf: float
    pkey: str
    source: str  # "hi", "en", "jee"


class HinglishCorrector:
    """Loads compact lexicons once and runs fast (<5 ms) low-confidence post-correction."""

    def __init__(self, lexicon_dir: Path | None = None) -> None:
        self.lexicon_dir = lexicon_dir or LEXICON_DIR
        self.entries: dict[str, LexiconEntry] = {}
        self.by_pkey: dict[str, list[str]] = defaultdict(list)
        # Phonetic key buckets and 1-delete index (SymSpell-style) for sub-ms ed=1 lookup
        self.pkeys_by_del: dict[str, set[str]] = defaultdict(set)
        self._pkey_seen: set[str] = set()
        # Bigrams: (w1, w2) -> count
        self.bigrams: dict[tuple[str, str], int] = {}
        # Multi-word / spoken-symbol aliases: tuple(lower_tokens) -> canonical display string
        self.aliases: dict[tuple[str, ...], str] = {}
        # Gated aliases (only apply if chapter context contains the canonical or low-conf)
        self.gated_aliases: dict[tuple[str, ...], str] = {}
        self.max_alias_len: int = 1
        self._loaded = False

    def load(self) -> None:
        if self._loaded:
            return
        self._loaded = True
        self._load_freq_tsv(self.lexicon_dir / "en_freq.tsv", source="en")
        self._load_freq_tsv(self.lexicon_dir / "hinglish_freq.tsv", source="hi")
        self._load_jee_glossary(self.lexicon_dir / "jee_glossary.tsv")
        self._load_bigrams(self.lexicon_dir / "hinglish_bigrams.tsv")
        # Build 1-delete index for phonetic keys with reasonably common words (O(L) lookup, low RAM)
        for pk in self._pkey_seen:
            if len(pk) < 3 or len(pk) > 20:
                continue
            if not any(self.entries[w].zipf >= 3.2 or self.entries[w].source == "jee" for w in self.by_pkey.get(pk, ())):
                continue
            for i in range(len(pk)):
                d = pk[:i] + pk[i + 1:]
                self.pkeys_by_del[d].add(pk)

    def _add_entry(self, display: str, zipf: float, source: str) -> None:
        low = display.lower()
        if not low:
            return
        existing = self.entries.get(low)
        if existing is not None:
            # Prefer JEE casing, keep higher frequency
            new_display = display if source == "jee" else existing.display
            new_zipf = max(existing.zipf, zipf)
            new_src = "jee" if source == "jee" else existing.source
            existing.display = new_display
            existing.zipf = new_zipf
            existing.source = new_src
            return
        pk = phonetic_key(low)
        entry = LexiconEntry(display=display, low=low, zipf=zipf, pkey=pk, source=source)
        self.entries[low] = entry
        if pk:
            self.by_pkey[pk].append(low)
            self._pkey_seen.add(pk)

    def _load_freq_tsv(self, path: Path, source: str) -> None:
        if not path.exists():
            return
        with path.open(encoding="utf-8") as f:
            for line in f:
                if not line or line.startswith("#"):
                    continue
                parts = line.rstrip("\n").split("\t")
                if len(parts) < 2:
                    continue
                w = parts[0].strip()
                try:
                    z = float(parts[1])
                except ValueError:
                    continue
                self._add_entry(w, z, source)

    def _load_jee_glossary(self, path: Path) -> None:
        if not path.exists():
            return
        # Aliases that collide with everyday English words ("h i" -> "HI") are gated
        ambiguous_alias = {"h i", "q", "queue", "ka", "kb", "ph"}
        with path.open(encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#"):
                    continue
                parts = line.split("\t")
                if len(parts) < 2:
                    continue
                canon = parts[0].strip()
                aliases_raw = parts[1].strip()
                zipf = float(parts[3]) if len(parts) >= 4 else 5.6
                # Add single-word canonical and component words
                canon_toks = canon.split()
                if len(canon_toks) == 1:
                    self._add_entry(canon, zipf, "jee")
                else:
                    for tok in canon_toks:
                        if len(tok) >= 3:
                            self._add_entry(tok, max(4.5, zipf - 0.6), "jee")
                for al in aliases_raw.split("|"):
                    al_norm = re.sub(r"[^a-z0-9'\s]", " ", al.lower())
                    al_norm = _MULTI_SPACE_RE.sub(" ", al_norm).strip()
                    if not al_norm:
                        continue
                    al_toks = tuple(al_norm.split())
                    if al_norm == canon.lower():
                        continue
                    if al_norm in ambiguous_alias:
                        self.gated_aliases[al_toks] = canon
                    else:
                        self.aliases[al_toks] = canon
                    if len(al_toks) > self.max_alias_len:
                        self.max_alias_len = len(al_toks)

    def _load_bigrams(self, path: Path) -> None:
        if not path.exists():
            return
        with path.open(encoding="utf-8") as f:
            for line in f:
                if not line or line.startswith("#"):
                    continue
                parts = line.rstrip("\n").split("\t")
                if len(parts) < 3:
                    continue
                try:
                    self.bigrams[(parts[0], parts[1])] = int(parts[2])
                except ValueError:
                    continue

    def _chapter_vocab(self, chapter_terms: Iterable[str] | None) -> tuple[dict[str, str], dict[str, list[str]], dict[tuple[str, ...], str]]:
        """Build fast lookup sets from active chapter terms."""
        single: dict[str, str] = {}
        by_pk: dict[str, list[str]] = defaultdict(list)
        phrases: dict[tuple[str, ...], str] = {}
        if not chapter_terms:
            return single, by_pk, phrases
        for raw in chapter_terms:
            t = re.sub(r"\s+", " ", str(raw or "")).strip(" ,;:.()[]{}\"'")
            if not t:
                continue
            toks = t.split()
            if len(toks) == 1:
                low = t.lower()
                single[low] = t
                pk = phonetic_key(low)
                if pk:
                    by_pk[pk].append(low)
            else:
                key = tuple(w.lower() for w in toks)
                if len(key) <= 4:
                    phrases[key] = t
                for tok in toks:
                    if len(tok) >= 4:
                        low = tok.lower()
                        single.setdefault(low, tok)
                        pk = phonetic_key(low)
                        if pk:
                            by_pk[pk].append(low)
        return single, by_pk, phrases

    def _is_known(self, word_low: str, chapter_single: dict[str, str]) -> bool:
        return (
            word_low in self.entries
            or word_low in chapter_single
            or word_low in _PROTECTED_WORDS
            or word_low in CANONICAL_SPELLING
            or word_low.isdigit()
        )

    def _generate_candidates(
        self,
        word_low: str,
        chapter_single: dict[str, str],
        chapter_by_pk: dict[str, list[str]],
    ) -> list[tuple[str, str, float, bool]]:
        """Return candidate tuples: (display, low, zipf, is_chapter)."""
        pk = phonetic_key(word_low)
        cands: dict[str, tuple[str, str, float, bool]] = {}

        def _add(low: str, display: str, zipf: float, is_chap: bool) -> None:
            if low == word_low or abs(len(low) - len(word_low)) > 3:
                return
            prev = cands.get(low)
            if prev is None or (is_chap and not prev[3]) or zipf > prev[2]:
                cands[low] = (display, low, zipf, is_chap)

        # 1. Exact phonetic-key matches in global lexicon + chapter vocab
        if pk:
            for low in self.by_pkey.get(pk, ()):
                e = self.entries[low]
                _add(low, e.display, e.zipf, low in chapter_single)
            for low in chapter_by_pk.get(pk, ()):
                _add(low, chapter_single[low], max(5.5, self.entries[low].zipf if low in self.entries else 5.5), True)

        # 2. Phonetic keys within edit distance 1 via 1-delete index (handles samad->samajh, etc.)
        if pk and 3 <= len(pk) <= 20:
            neighbor_pks: set[str] = set()
            # Insertion neighbor (cpk has 1 extra char -> pk is a 1-delete of cpk)
            neighbor_pks.update(self.pkeys_by_del.get(pk, ()))
            # Deletion & substitution neighbors (delete 1 char from pk)
            for i in range(len(pk)):
                d = pk[:i] + pk[i + 1:]
                if d in self.by_pkey:
                    neighbor_pks.add(d)
                neighbor_pks.update(self.pkeys_by_del.get(d, ()))
            neighbor_pks.discard(pk)
            for cpk in neighbor_pks:
                if damerau_levenshtein(pk, cpk) == 1:
                    for low in self.by_pkey.get(cpk, ()):
                        e = self.entries[low]
                        if e.zipf >= 3.2 or e.source == "jee" or low in chapter_single:
                            _add(low, e.display, e.zipf, low in chapter_single)

        # 3. Direct scan of active chapter terms (small list, always high value)
        for low, display in chapter_single.items():
            if abs(len(low) - len(word_low)) <= 2 and damerau_levenshtein(word_low, low) <= 2:
                _add(low, display, max(5.6, self.entries[low].zipf if low in self.entries else 5.6), True)

        return list(cands.values())

    def score_candidate(
        self,
        orig_low: str,
        orig_pk: str,
        cand_low: str,
        cand_zipf: float,
        is_chapter: bool,
        *,
        prev_low: str = "",
        next_low: str = "",
        use_bigram: bool = True,
    ) -> float:
        """Higher is better: closeness × frequency × chapter boost (+ optional bigram bonus)."""
        ed = damerau_levenshtein(orig_low, cand_low)
        cpk = phonetic_key(cand_low)
        ped = damerau_levenshtein(orig_pk, cpk) if orig_pk and cpk else ed

        max_len = max(len(orig_low), len(cand_low), 1)
        max_ed = 1 if len(orig_low) <= 4 else (2 if len(orig_low) <= 8 else 3)
        if ed > max_ed and ped > 1:
            return -1e9
        # Disallow wild short-word rewrites unless phonetic key matches closely
        if len(orig_low) <= 3 and ped > 0 and ed > 1:
            return -1e9

        raw_close = max(0.05, 1.0 - (ed / (max_len + 0.5)))
        phon_close = max(0.05, 1.0 - (ped / (max(len(orig_pk), len(cpk), 1) + 0.5)))
        closeness = 0.45 * raw_close + 0.55 * phon_close
        if ped == 0:
            closeness *= 1.35
        elif ped == 1 and ed <= 2:
            closeness *= 1.08

        freq_factor = max(0.4, cand_zipf / 5.0)
        chapter_boost = 1.45 if is_chapter else 1.0

        score = closeness * freq_factor * chapter_boost

        if use_bigram and self.bigrams:
            bg_bonus = 0.0
            if prev_low:
                c = self.bigrams.get((prev_low, cand_low), 0)
                if c > 0:
                    bg_bonus += min(0.45, 0.12 * math.log1p(c))
            if next_low:
                c = self.bigrams.get((cand_low, next_low), 0)
                if c > 0:
                    bg_bonus += min(0.45, 0.12 * math.log1p(c))
            score += bg_bonus

        return score

    def _apply_aliases(
        self,
        tokens: list[str],
        probs: list[float | None],
        chapter_single: dict[str, str],
        prob_threshold: float,
    ) -> tuple[list[str], list[float | None], list[WordCorrection]]:
        """Replace multi-word / spoken-symbol JEE aliases (longest match first)."""
        n = len(tokens)
        out_toks: list[str] = []
        out_probs: list[float | None] = []
        corrs: list[WordCorrection] = []
        i = 0
        chap_lows = set(chapter_single.keys())

        while i < n:
            matched = False
            max_k = min(self.max_alias_len, n - i)
            for k in range(max_k, 0, -1):
                chunk = tokens[i:i + k]
                lead, _, _ = _split_punct(chunk[0])
                _, _, trail = _split_punct(chunk[-1])
                # Strip punctuation from interior tokens for matching
                norm_seq = tuple(re.sub(r"[^a-z0-9']", "", _split_punct(c)[1].lower()) for c in chunk)
                if not all(norm_seq):
                    continue
                canon = self.aliases.get(norm_seq)
                gated = False
                if canon is None and norm_seq in self.gated_aliases:
                    canon = self.gated_aliases[norm_seq]
                    gated = True
                if canon is None:
                    continue
                # Skip if already exact match (case-sensitive except trailing punct)
                orig_joined = " ".join(_split_punct(c)[1] for c in chunk)
                if orig_joined == canon:
                    continue
                # Don't apply single-word alias to a high-confidence everyday word
                chunk_probs = [p for p in probs[i:i + k] if p is not None]
                min_p = min(chunk_probs) if chunk_probs else 0.5
                if gated:
                    if canon.lower() not in chap_lows and min_p >= prob_threshold:
                        continue
                # For 1-word aliases like "queue" -> "Q", require low confidence or JEE chapter context
                if k == 1 and norm_seq[0] in ("queue", "casey", "kacee", "nice"):
                    if min_p >= prob_threshold and canon.lower() not in chap_lows:
                        continue

                out_toks.append(lead + canon + trail)
                out_probs.append(min_p if chunk_probs else None)
                corrs.append(WordCorrection(
                    original=orig_joined,
                    corrected=canon,
                    reason="alias",
                    prob=round(min_p, 3) if chunk_probs else None,
                ))
                i += k
                matched = True
                break
            if not matched:
                out_toks.append(tokens[i])
                out_probs.append(probs[i])
                i += 1
        return out_toks, out_probs, corrs

    def correct(
        self,
        text: str,
        *,
        word_infos: list[dict] | None = None,
        avg_logprob: float | None = None,
        chapter_terms: Iterable[str] | None = None,
        prob_threshold: float = 0.72,
        oov_prob_threshold: float = 0.92,
        logprob_threshold: float = -0.55,
        use_bigram: bool = True,
        canonicalize: bool = True,
    ) -> tuple[str, list[WordCorrection]]:
        """Post-correct low-confidence words and canonicalize Hinglish spelling.

        Returns `(corrected_text, list_of_corrections)`.
        """
        self.load()
        src = (text or "").strip()
        if not src:
            return "", []
        # Normalize occasional Greek math symbols emitted by Whisper (e.g. Δn -> delta n)
        src = src.replace("Δ", "delta ").replace("₃", "3").replace("₂", "2").replace("₄", "4")
        src = _MULTI_SPACE_RE.sub(" ", src).strip()

        tokens = src.split()
        # Align per-word probabilities if Whisper provided them
        probs: list[float | None] = [None] * len(tokens)
        if word_infos:
            if len(word_infos) == len(tokens):
                for idx, wi in enumerate(word_infos):
                    p = wi.get("probability", wi.get("prob"))
                    if p is not None:
                        probs[idx] = float(p)
            else:
                # Best-effort positional match by normalized token text
                wi_idx = 0
                for idx, tok in enumerate(tokens):
                    t_norm = re.sub(r"[^a-z0-9]", "", tok.lower())
                    for j in range(wi_idx, min(len(word_infos), wi_idx + 4)):
                        w_txt = str(word_infos[j].get("w", word_infos[j].get("word", "")))
                        w_norm = re.sub(r"[^a-z0-9]", "", w_txt.lower())
                        if w_norm and (w_norm == t_norm or w_norm in t_norm or t_norm in w_norm):
                            p = word_infos[j].get("probability", word_infos[j].get("prob"))
                            if p is not None:
                                probs[idx] = float(p)
                            wi_idx = j + 1
                            break

        chapter_single, chapter_by_pk, _chapter_phrases = self._chapter_vocab(chapter_terms)
        corrs: list[WordCorrection] = []

        # Pass 1: spoken-symbol & multi-word JEE aliases
        tokens, probs, alias_corrs = self._apply_aliases(tokens, probs, chapter_single, prob_threshold)
        corrs.extend(alias_corrs)

        # Pass 2: single-word low-confidence correction
        seg_low_conf = avg_logprob is not None and avg_logprob < logprob_threshold
        norm_toks = [re.sub(r"[^a-z0-9']", "", _split_punct(t)[1].lower()) for t in tokens]

        out_tokens: list[str] = []
        for idx, tok in enumerate(tokens):
            lead, core, trail = _split_punct(tok)
            # Skip hyphenated fragments (e.g. "q-or", "q-me") unless handled by explicit alias pass
            if not core or "-" in core or " " in core or len(core) <= 2 or core.isdigit():
                out_tokens.append(tok)
                continue
            low = core.lower()
            # Avoid fuzzy-rewriting accidental letter+digit tokens (e.g. "Ho2" from "ho to") into formulas like "SO2"
            if any(ch.isdigit() for ch in low) and any(ch.isalpha() for ch in low):
                out_tokens.append(tok)
                continue
            prob = probs[idx]
            is_known = self._is_known(low, chapter_single)
            if low in _PROTECTED_WORDS:
                out_tokens.append(tok)
                continue

            # Determine whether this word is eligible for correction
            if prob is not None:
                is_low_conf = (prob < prob_threshold) or (not is_known and prob < oov_prob_threshold) or seg_low_conf
            else:
                # No per-word prob available: only correct OOV or when whole segment is low-conf
                is_low_conf = (not is_known) or seg_low_conf

            if not is_low_conf:
                out_tokens.append(tok)
                continue

            orig_entry = self.entries.get(low)
            orig_pk = phonetic_key(low)
            prev_low = CANONICAL_SPELLING.get(norm_toks[idx - 1], norm_toks[idx - 1]) if idx > 0 else ""
            next_low = CANONICAL_SPELLING.get(norm_toks[idx + 1], norm_toks[idx + 1]) if idx + 1 < len(norm_toks) else ""

            # Baseline score of keeping the original word
            if orig_entry is not None:
                orig_score = 1.0 * max(0.4, orig_entry.zipf / 5.0) * (1.45 if low in chapter_single else 1.0)
                if use_bigram and self.bigrams:
                    if prev_low and (prev_low, low) in self.bigrams:
                        orig_score += min(0.45, 0.12 * math.log1p(self.bigrams[(prev_low, low)]))
                    if next_low and (low, next_low) in self.bigrams:
                        orig_score += min(0.45, 0.12 * math.log1p(self.bigrams[(low, next_low)]))
            elif low in chapter_single:
                orig_score = 1.5
            else:
                orig_score = 0.0

            cands = self._generate_candidates(low, chapter_single, chapter_by_pk)
            best_cand: tuple[str, str, float, bool] | None = None
            best_score = -1e9
            for disp, clow, czipf, is_chap in cands:
                sc = self.score_candidate(
                    low, orig_pk, clow, czipf, is_chap,
                    prev_low=prev_low, next_low=next_low,
                    use_bigram=use_bigram,
                )
                if sc > best_score:
                    best_score = sc
                    best_cand = (disp, clow, czipf, is_chap)

            # Conservative margin so we don't turn valid words into wrong ones
            margin = 0.12 if orig_entry is None else 0.30
            if best_cand is not None and best_score >= max(0.62, orig_score + margin):
                new_core = _match_case(core, best_cand[0])
                out_tokens.append(lead + new_core + trail)
                corrs.append(WordCorrection(
                    original=core,
                    corrected=new_core,
                    reason="chapter" if best_cand[3] else "lexicon",
                    prob=round(prob, 3) if prob is not None else None,
                ))
            else:
                out_tokens.append(tok)

        result = " ".join(out_tokens)
        if canonicalize:
            result = canonicalize_text(result)
        return result, corrs


_DEFAULT_CORRECTOR: HinglishCorrector | None = None


def get_corrector() -> HinglishCorrector:
    global _DEFAULT_CORRECTOR
    if _DEFAULT_CORRECTOR is None:
        c = HinglishCorrector()
        c.load()
        _DEFAULT_CORRECTOR = c
    return _DEFAULT_CORRECTOR
