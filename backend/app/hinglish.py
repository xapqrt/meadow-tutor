"""Hinglish lexicon for the Meadow Tutor voice friend (keyless, pure logic).

Vivaan's mandate calls Meadow Tutor a Hinglish voice friend. Students mix romanized
Hindi into study talk ("ye theorem samajh nahi aaya"). This module is the deterministic
half of that: gloss the Hindi words, canonize a mixed sentence into searchable English
study text, and give the tutor Hinglish scaffolds it can speak without any API key.
The Sarvam live path (Mayura translate + 105b) upgrades all of this when the key lands;
nothing here calls the network.
"""

from __future__ import annotations

import re

# romanized Hindi -> (english gloss, devanagari). Study-talk words only.
GLOSSARY: dict[str, tuple[str, str]] = {
    "ye": ("this", "यह"),
    "samajh": ("understand", "समझ"),
    "samajh nahi aaya": ("I did not understand", "समझ नहीं आया"),
    "sawaal": ("question", "सवाल"),
    "jawaab": ("answer", "जवाब"),
    "padhai": ("studying", "पढ़ाई"),
    "yaad": ("remember", "याद"),
    "bhool": ("forget", "भूल"),
    "chapter": ("chapter", "अध्याय"),
    "theorem": ("theorem", "प्रमेय"),
    "doubt": ("doubt", "संदेह"),
    "revision": ("revision", "पुनरावृत्ति"),
    "exam": ("exam", "परीक्षा"),
    "time": ("time", "समय"),
    "rat": ("night", "रात"),
    "aaj": ("today", "आज"),
    "kal": ("tomorrow", "कल"),
    "abhi": ("right now", "अभी"),
    "thoda": ("a little", "थोड़ा"),
    "zyada": ("too much", "ज़्यादा"),
    "aasan": ("easy", "आसान"),
    "mushkil": ("difficult", "मुश्किल"),
    "batao": ("tell me", "बताओ"),
    "dikha": ("show", "दिखा"),
    "phir se": ("again", "फिर से"),
    "dhire": ("slowly", "धीरे"),
    "jaldi": ("quickly", "जल्दी"),
    "sahi": ("correct", "सही"),
    "galat": ("wrong", "गलत"),
}

_MULTIWORD = sorted((k for k in GLOSSARY if " " in k), key=len, reverse=True)
_WORDS = sorted((k for k in GLOSSARY if " " not in k), key=len, reverse=True)


def _tokenize(text: str) -> list[str]:
    return re.findall(r"[A-Za-z]+|\S", text)


def canonize(text: str) -> str:
    """Rewrite a Hinglish study sentence into canonical English for search and quiz matching.

    "ye theorem samajh nahi aaya" -> "theorem I did not understand". Unknown tokens pass
    through untouched, so pure English and pure Devanagari text round-trip safely.
    """
    if not text or not text.strip():
        return ""
    out = text
    for phrase in _MULTIWORD:
        out = re.sub(re.escape(phrase), GLOSSARY[phrase][0], out, flags=re.IGNORECASE)
    out = re.sub(
        r"[A-Za-z']+",
        lambda m: GLOSSARY.get(m.group(0).lower(), (m.group(0), ""))[0],
        out,
    )
    return re.sub(r"\s+", " ", out).strip()


def gloss(text: str) -> list[dict]:
    """Gloss every Hinglish word or phrase found in text, for the tutor's word tips."""
    hits: list[dict] = []
    if not text:
        return hits
    for phrase in _MULTIWORD:
        if re.search(re.escape(phrase), text, flags=re.IGNORECASE):
            eng, dev = GLOSSARY[phrase]
            hits.append({"hinglish": phrase, "english": eng, "devanagari": dev})
    for word in re.findall(r"[A-Za-z']+", text.lower()):
        if word in GLOSSARY and word not in {h["hinglish"] for h in hits}:
            eng, dev = GLOSSARY[word]
            hits.append({"hinglish": word, "english": eng, "devanagari": dev})
    return hits


def explain_hinglish(topic: str) -> dict:
    """Keyless Hinglish explanation scaffold for the voice friend: L1 minta, L2 Formal, L3 Exam."""
    topic = (topic or "").strip()
    if not topic:
        return {"topic": "", "levels": [], "lines": []}
    levels = [
        {"level": "L1 minta", "line": f"{topic} ko aise samjho jaise dost ko samjha rahe ho: pehle ek line mein matlab, phir ek chhota example."},
        {"level": "L2 Formal", "line": f"{topic}: definition, ek worked example, aur jahan students galat ho jaate hain."},
        {"level": "L3 Exam", "line": f"{topic} se JEE mein kaise poocha jaata hai: mark weightage, common traps, ek PYQ-style sawaal."},
    ]
    return {"topic": topic, "levels": levels, "lines": [lv["line"] for lv in levels]}


_MARKERS = frozenset({
    "ye", "yeh", "hai", "hain", "nahi", "nahin", "kya", "kyun", "kaise", "aaya",
    "aata", "aur", "bhai", "yaar", "matlab", "theek", "haan", "lekin", "bahut",
    "mujhe", "humein", "tum", "aap", "hum", "par",
})
_AMBIGUOUS = frozenset({"hai", "main", "par", "aur"})

# voicelive marker set merged in Dec 25: one lexicon drives both the feature layer and the voice loop
_MARKERS = _MARKERS | frozenset({"kyu", "kahan", "mein", "wala", "wali", "wale", "achha", "accha", "thik", "bata", "karna", "karte", "karo", "hota", "hoti", "hote", "sakta", "sakte", "agar", "phir", "fir", "kaunsa", "kaunsi", "kisko", "iska", "uska", "unki", "apna", "apni", "mera", "meri", "tera", "teri", "tujhe", "chahiye", "lagta", "raha", "rahi", "rahe", "gaya", "gayi", "gaye", "hua", "hui", "hue", "kuch", "sab", "kam", "yahan", "wahan", "kyuki", "kyunki", "isliye", "dobara", "samjhao", "samjha", "dekho", "bolo", "suno", "bilkul", "shukriya", "bas"})
_AMBIGUOUS = _AMBIGUOUS | frozenset({"bas", "kam", "fir", "hum"})


def is_hinglish(text: str) -> bool:
    """Cheap keyless check: Devanagari, 2+ glossary/marker hits, or one unambiguous marker."""
    if not text:
        return False
    if re.search(r"[\u0900-\u097F]", text):
        return True
    toks = re.findall(r"[A-Za-z']+", text.lower())
    hits = [t for t in toks if t in GLOSSARY or t in _MARKERS]
    if len(hits) >= 2:
        return True
    return len(hits) == 1 and (len(toks) == 1 or hits[0] not in _AMBIGUOUS)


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



def lexicon() -> dict:
    """The full map, for docs and future UI surfaces."""
    return {"phrases": [[p, r] for p, r in PHRASES], "words": dict(WORDS)}
