"""Hinglish helpers: Devanagari -> natural romanized Latin transliteration and detection."""
from __future__ import annotations

import re

# Independent vowels
_VOWELS = {
    "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo",
    "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au",
    "ऑ": "o", "ऍ": "e",
}

# Vowel matras (dependent signs)
_MATRAS = {
    "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
    "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
    "ॉ": "o", "ॅ": "e",
}

# Consonants (without inherent 'a')
_CONSONANTS = {
    "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "ng",
    "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "ny",
    "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
    "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
    "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
    "य": "y", "र": "r", "ल": "l", "ळ": "l", "व": "v",
    "श": "sh", "ष": "sh", "स": "s", "ह": "h",
    "क़": "q", "ख़": "kh", "ग़": "gh", "ज़": "z", "ड़": "r", "ढ़": "rh", "फ़": "f",
}

_NUKTA_MAP = {
    "क": "q", "ख": "kh", "ग": "gh", "ज": "z", "ड": "r", "ढ": "rh", "फ": "f",
}

_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_VIRAMA = "्"
_NUKTA = "़"
_ANUSVARA = "ं"
_CHANDRABINDU = "ँ"
_VISARGA = "ः"

# Common exact-word Hinglish spellings (much more natural than strict schwa rules)
_WORD_FIXES = {
    "नहीं": "nahi",
    "नही": "nahi",
    "है": "hai",
    "हैं": "hain",
    "मैं": "main",
    "में": "mein",
    "यह": "yeh",
    "ये": "ye",
    "वह": "woh",
    "वो": "wo",
    "क्या": "kya",
    "क्यों": "kyun",
    "क्यूं": "kyun",
    "कैसे": "kaise",
    "कब": "kab",
    "कहाँ": "kahan",
    "कहा": "kaha",
    "कौन": "kaun",
    "यार": "yaar",
    "भाई": "bhai",
    "समझ": "samajh",
    "आया": "aaya",
    "आता": "aata",
    "वाला": "wala",
    "वाली": "wali",
    "वाले": "wale",
    "aur": "aur",
    "और": "aur",
    "कि": "ki",
    "की": "ki",
    "के": "ke",
    "का": "ka",
    "को": "ko",
    "से": "se",
    "पर": "par",
    "भी": "bhi",
    "तो": "to",
    "ही": "hi",
    "हो": "ho",
    "होता": "hota",
    "होती": "hoti",
    "होते": "hote",
    "कर": "kar",
    "करना": "karna",
    "करते": "karte",
    "सकता": "sakta",
    "सकते": "sakte",
    "बताओ": "batao",
    "बता": "bata",
    "अच्छा": "achha",
    "ठीक": "theek",
    "हाँ": "haan",
    "हां": "haan",
    "अब": "ab",
    "फिर": "phir",
    "अगर": "agar",
    "लेकिन": "lekin",
    "मतलब": "matlab",
    "सवाल": "sawaal",
    "जवाब": "jawaab",
    "दोबारा": "dobara",
    "थोड़ा": "thoda",
    "ज्यादा": "zyada",
    "ज़्यादा": "zyada",
    "कम": "kam",
    "बहुत": "bahut",
    "एक": "ek",
    "दो": "do",
    "सी": "c",
}

# Common romanized Hinglish markers (avoid English homographs like "me", "to", "hi", "do", "is")
HINGLISH_MARKERS = frozenset({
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


def has_devanagari(text: str) -> bool:
    return bool(_DEVANAGARI_RE.search(text or ""))


def _transliterate_word(word: str) -> str:
    # Strip trailing punctuation for dictionary check
    m = re.match(r"^([^\u0900-\u097F]*)([\u0900-\u097F]+)([^\u0900-\u097F]*)$", word)
    if not m:
        return word
    lead, core, trail = m.groups()
    if core in _WORD_FIXES:
        return lead + _WORD_FIXES[core] + trail

    out: list[str] = []
    i = 0
    n = len(core)
    while i < n:
        ch = core[i]
        if ch in _VOWELS:
            out.append(_VOWELS[ch])
            i += 1
            continue
        if ch in _CONSONANTS:
            cons = _CONSONANTS[ch]
            if i + 1 < n and core[i + 1] == _NUKTA:
                cons = _NUKTA_MAP.get(ch, cons)
                i += 1
            nxt = core[i + 1] if i + 1 < n else ""
            if nxt == _VIRAMA:
                out.append(cons)
                i += 2
            elif nxt in _MATRAS:
                out.append(cons + _MATRAS[nxt])
                i += 2
            else:
                # Drop final inherent schwa for natural Hindi pronunciation
                if i + 1 == n and len(core) > 1:
                    out.append(cons)
                else:
                    out.append(cons + "a")
                i += 1
            continue
        if ch in (_ANUSVARA, _CHANDRABINDU):
            # 'm' before labials (p/b/bh/m), else 'n'
            nxt = core[i + 1] if i + 1 < n else ""
            out.append("m" if nxt in {"प", "फ", "ब", "भ", "म"} else "n")
            i += 1
            continue
        if ch == _VISARGA:
            out.append("h")
            i += 1
            continue
        if ch == "।":
            out.append(".")
            i += 1
            continue
        if ch in _MATRAS:
            out.append(_MATRAS[ch])
            i += 1
            continue
        if ch == _VIRAMA or ch == _NUKTA:
            i += 1
            continue
        out.append(ch)
        i += 1
    # Collapse trailing "aa" artifact from common words if weird, keep normal
    res = "".join(out)
    res = re.sub(r"a$", "", res) if len(res) > 3 and res.endswith("aa") is False else res
    return lead + res + trail


def to_roman_hinglish(text: str) -> str:
    """Convert any Devanagari runs in `text` to natural romanized Hinglish (Latin script)."""
    if not text or not has_devanagari(text):
        return text
    # Replace Devanagari words while preserving English tokens, maths, punctuation
    return re.sub(r"[\u0900-\u097F]+", lambda m: _transliterate_word(m.group(0)), text)


def is_hinglish(text: str) -> bool:
    """Detect whether a student utterance is Hinglish (Devanagari or >=1 clear Hindi marker)."""
    if not text:
        return False
    if has_devanagari(text):
        return True
    toks = re.findall(r"[A-Za-z']+", text.lower())
    if not toks:
        return False
    hits = sum(1 for t in toks if t in HINGLISH_MARKERS)
    # 1 strong marker in a short utterance, or >=2 markers in longer ones
    if hits >= 2:
        return True
    if hits == 1:
        single_ok = toks[0] if len(toks) == 1 else None
        if single_ok or any(t in (HINGLISH_MARKERS - {"aur", "hai", "main", "par", "bas", "kam", "fir", "hum"}) for t in toks):
            return True
    return False
