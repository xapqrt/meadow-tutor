"""Build compact TSV lexicons under voice/lexicon/ from open-licensed sources.

Sources:
- Dakshina Hindi v1.0 (CC BY-SA 4.0) via Hugging Face parquet mirror:
  https://huggingface.co/datasets/Anvesh-Lankala/Copy_Dakshina_Google_research_dataset/resolve/main/data/hi-00000-of-00001.parquet
- wordfreq 3.1.1 (code: Apache-2.0, data: CC BY-SA 4.0):
  https://github.com/rspeer/wordfreq

Run (does not add pyarrow to voice/.venv):
  ~/.local/bin/uv run --with pyarrow python voice/lexicon/build_lexicons.py /tmp/dakshina_hi.parquet
"""
from __future__ import annotations

import json
import math
import re
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent

# Conversational Hinglish words often underrepresented in Wikipedia-based Dakshina.
# Stored as canonical_word -> minimum zipf-equivalent score (roughly 1..7 scale).
CONVERSATIONAL_HINGLISH = {
    "yaar": 5.5, "bhai": 5.8, "mujhe": 5.8, "tujhe": 5.0, "humein": 5.2, "tumhein": 5.0,
    "aapko": 5.4, "tumko": 4.8, "isko": 5.3, "usko": 5.3, "kisko": 5.0, "iska": 5.3,
    "uska": 5.3, "unki": 5.2, "unka": 5.2, "unke": 5.2, "apna": 5.4, "apni": 5.4,
    "apne": 5.4, "mera": 5.6, "meri": 5.6, "mere": 5.6, "tera": 5.2, "teri": 5.2,
    "hum": 5.8, "tum": 5.6, "aap": 5.8, "nahi": 6.6, "haan": 6.0, "hain": 6.2,
    "hai": 6.8, "tha": 5.8, "thi": 5.7, "the": 5.5, "hota": 5.8, "hoti": 5.7,
    "hote": 5.6, "hoga": 5.6, "hogi": 5.4, "hua": 5.8, "hui": 5.6, "hue": 5.5,
    "samajh": 5.8, "samjhao": 5.5, "samjha": 5.4, "samjhe": 5.3, "samjhte": 5.2,
    "samajhna": 5.2, "aaya": 5.8, "aata": 5.6, "aati": 5.5, "aate": 5.4, "aaye": 5.4,
    "aayega": 5.3, "aayegi": 5.1, "wala": 5.8, "wali": 5.5, "wale": 5.6,
    "kya": 6.3, "kyun": 5.8, "kyunki": 5.6, "kaise": 5.9, "kahan": 5.7, "kab": 5.6,
    "kaun": 5.7, "kaunsa": 5.4, "kaunsi": 5.3, "mein": 6.6, "main": 6.2, "par": 6.0,
    "pe": 5.9, "se": 6.5, "ko": 6.4, "ka": 6.5, "ke": 6.6, "ki": 6.5, "ne": 6.2,
    "aur": 6.4, "ya": 5.8, "to": 6.3, "bhi": 6.2, "hi": 6.1, "ye": 6.2, "wo": 6.0,
    "batao": 5.7, "bata": 5.6, "batana": 5.2, "bolo": 5.5, "bol": 5.3, "suno": 5.3,
    "dekho": 5.6, "ruko": 5.5, "ruk": 5.2, "chalo": 5.6, "chal": 5.3, "chalta": 5.3,
    "aage": 5.6, "peeche": 5.4, "upar": 5.6, "neeche": 5.5, "phir": 5.9, "abhi": 5.7,
    "ab": 5.9, "pehle": 5.6, "baad": 5.7, "dobara": 5.4, "thoda": 5.7, "thodi": 5.5,
    "zyada": 5.8, "kam": 5.6, "bahut": 5.9, "bohot": 5.2, "bilkul": 5.5, "achha": 5.8,
    "theek": 5.7, "sahi": 5.7, "galat": 5.6, "matlab": 5.7, "sawaal": 5.4, "jawaab": 5.3,
    "agar": 5.8, "lekin": 5.8, "isliye": 5.6, "toh": 5.0, "bas": 5.6, "kuch": 5.8,
    "sab": 5.7, "ek": 6.2, "do": 5.9, "teen": 5.6, "chaar": 5.4, "paanch": 5.3,
    "badha": 5.4, "badhane": 5.3, "badhta": 5.3, "badhti": 5.1, "badhega": 5.2,
    "ghata": 5.2, "ghatane": 5.1, "ghatta": 5.1, "ghatega": 5.1, "badal": 5.4,
    "badalta": 5.2, "nikalte": 5.4, "nikalna": 5.3, "nikalo": 5.3, "nikaal": 5.2,
    "dalne": 5.3, "daalne": 5.0, "daalo": 5.2, "rakh": 5.3, "rakho": 5.3, "rakhna": 5.2,
    "karein": 5.5, "karen": 5.1, "karna": 5.7, "karte": 5.6, "karta": 5.6, "karti": 5.5,
    "karo": 5.6, "kar": 5.9, "kiya": 5.7, "karenge": 5.4, "karke": 5.5,
    "gaya": 5.8, "gayi": 5.6, "gaye": 5.6, "jaata": 5.5, "jaati": 5.4, "jaate": 5.4,
    "raha": 5.9, "rahi": 5.7, "rahe": 5.7, "rehta": 5.4, "rehti": 5.2, "rehte": 5.2,
    "sakta": 5.7, "sakti": 5.5, "sakte": 5.6, "chahiye": 5.6, "lagta": 5.5, "lagti": 5.3,
    "milta": 5.5, "milti": 5.3, "milega": 5.4, "kidhar": 5.3, "idhar": 5.4, "udhar": 5.3,
    "yahan": 5.6, "wahan": 5.5, "kitna": 5.5, "kitni": 5.3, "kitne": 5.4, "itna": 5.5,
    "itni": 5.3, "itne": 5.3, "aisa": 5.5, "aisi": 5.3, "aise": 5.5, "jaise": 5.7,
    "jaisa": 5.4, "waise": 5.4, "tez": 5.2, "dheere": 5.2, "saath": 5.6, "liye": 5.7,
    "tarah": 5.5, "barabar": 5.4, "dono": 5.5, "seedha": 5.3, "ulta": 5.2, "na": 5.9,
    "naya": 5.4, "nayi": 5.2, "naye": 5.2, "purana": 5.1, "bada": 5.5, "chhota": 5.2,
    "baat": 5.6, "kaam": 5.6, "waqt": 5.3, "zindagi": 5.0, "dhyan": 5.3, "shukriya": 5.0,
    "namaste": 4.9, "sir": 5.2, "madam": 4.8, "beta": 5.0, "de": 5.6, "doon": 5.1,
    "lo": 5.3, "le": 5.5, "lena": 5.4, "dena": 5.4, "dikh": 5.2, "bhej": 5.0,
    "puch": 5.2, "poocho": 5.2, "likh": 5.2, "padh": 5.2, "soch": 5.3, "man": 5.3,
    "jaan": 5.2, "maan": 5.2, "jaaye": 5.3, "hone": 5.4, "hona": 5.5,
}

# Preferred canonical romanized spelling for high-frequency variants (avoid English homographs!).
# Used both for canonicalising final output and for collapsing Dakshina variant noise.
CANON_PREFER = {
    "nahin": "nahi", "nhi": "nahi", "nai": "nahi",
    "men": "mein",
    "yah": "ye", "yeh": "ye",
    "wah": "wo", "woh": "wo", "vo": "wo",
    "kyu": "kyun", "kyo": "kyun",
    "kyuki": "kyunki",
    "fir": "phir",
    "thik": "theek",
    "accha": "achha", "acha": "achha",
    "samaj": "samajh",
    "kia": "kya",
    "saath": "saath", "sath": "saath",
    "zyada": "zyada", "jyada": "zyada",
    "bohot": "bahut", "bht": "bahut",
    "ha": "haan",
    "karen": "karein",
    "daalne": "dalne",
    "sawal": "sawaal", "jawab": "jawaab",
    "vaala": "wala", "vala": "wala",
    "vaali": "wali", "vali": "wali",
    "vaale": "wale", "vale": "wale",
}

CONVERSATIONAL_BIGRAMS = [
    ("samajh", "nahi", 40), ("nahi", "aaya", 40), ("nahi", "hua", 30),
    ("nahi", "aata", 25), ("nahi", "hota", 30), ("samajh", "gaya", 35),
    ("samajh", "mein", 25), ("kya", "hota", 35), ("hota", "hai", 60),
    ("hoti", "hai", 45), ("hote", "hain", 40), ("hai", "na", 50),
    ("phir", "se", 45), ("se", "batao", 35), ("ruko", "ruko", 30),
    ("aage", "chalo", 35), ("kaise", "nikalte", 25), ("nikalte", "hain", 25),
    ("kaise", "calculate", 20), ("badhane", "pe", 25), ("pe", "kya", 25),
    ("kyun", "nahi", 30), ("kya", "difference", 25), ("difference", "hai", 25),
    ("wala", "formula", 20), ("wala", "method", 20), ("wala", "step", 20),
    ("aur", "k", 15), ("mein", "kya", 35), ("haan", "samajh", 25),
    ("mujhe", "batao", 30), ("bhai", "mujhe", 25), ("yaar", "ye", 30),
    ("thoda", "slow", 15), ("slow", "bolo", 15), ("clear", "nahi", 20),
    ("shift", "hoga", 20), ("tez", "hoti", 18), ("badha", "de", 18),
    ("de", "to", 25), ("ho", "to", 25), ("ki", "power", 25),
    ("is", "question", 20), ("question", "mein", 25), ("ka", "partial", 15),
    ("change", "kyun", 15), ("volume", "pe", 15), ("pe", "dalne", 15),
    ("dalne", "se", 20),
]

TOKEN_RE = re.compile(r"[a-z]+")


def build_hinglish(parquet_path: Path) -> None:
    import pyarrow.parquet as pq

    table = pq.read_table(parquet_path)
    word_counts: Counter[str] = Counter()
    bigram_counts: Counter[tuple[str, str]] = Counter()
    variant_to_native: dict[str, set[str]] = {}

    n_rows = table.num_rows
    rom_col = table["romanized"].to_pylist()
    align_col = table["token_alignment"].to_pylist()
    lex_col = table["lexicon_mapping"].to_pylist()

    for rom, aligns, lex_json in zip(rom_col, align_col, lex_col):
        if rom:
            toks = [t for t in TOKEN_RE.findall(rom.lower()) if 1 <= len(t) <= 24]
            # Collapse obvious Dakshina spellings into canonical for bigram consistency
            ctoks = [CANON_PREFER.get(t, t) for t in toks]
            for i in range(len(ctoks) - 1):
                w1, w2 = ctoks[i], ctoks[i + 1]
                if len(w1) >= 2 and len(w2) >= 2:
                    bigram_counts[(w1, w2)] += 1
        if aligns:
            for pair in aligns:
                rt = (pair.get("romanized_token") or "").lower().strip()
                nt = (pair.get("native_token") or "").strip()
                if not rt or not TOKEN_RE.fullmatch(rt) or len(rt) < 2:
                    continue
                # Skip tokens that look like pure ASCII copied verbatim
                canon = CANON_PREFER.get(rt, rt)
                word_counts[canon] += 1
                if nt:
                    variant_to_native.setdefault(canon, set()).add(nt)
        if lex_json:
            try:
                mapping = json.loads(lex_json)
            except Exception:
                mapping = {}
            for _nt, variants in mapping.items():
                if not isinstance(variants, list):
                    continue
                for v in variants:
                    vl = str(v).lower().strip()
                    if TOKEN_RE.fullmatch(vl) and len(vl) >= 2:
                        canon = CANON_PREFER.get(vl, vl)
                        word_counts[canon] += 1

    # Exclude common English words that sneak into Dakshina transliterations (e.g., "come", "key", "say")
    en_stop_collisions = {
        "come", "cum", "say", "key", "or", "is", "in", "on", "at", "an", "as", "by", "of",
        "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "has",
        "have", "had", "not", "but", "you", "all", "can", "her", "him", "his", "she", "one",
        "two", "new", "now", "way", "may", "who", "oil", "its", "out", "day", "get", "did",
        "set", "put", "end", "run", "man", "men", "per", "use", "our", "see", "own",
    }

    total_tokens = max(1, sum(word_counts.values()))
    scores: dict[str, float] = {}
    for w, c in word_counts.items():
        if w in en_stop_collisions and w not in CONVERSATIONAL_HINGLISH:
            continue
        if c < 2 and w not in CONVERSATIONAL_HINGLISH:
            continue
        # Convert relative frequency into a Zipf-like scale (~1.5..7.0)
        freq = c / total_tokens
        zipf = max(1.5, min(6.9, 9.0 + math.log10(max(freq, 1e-8)) - 2.0))
        scores[w] = round(zipf, 2)

    for w, z in CONVERSATIONAL_HINGLISH.items():
        scores[w] = max(scores.get(w, 0.0), z)

    # Keep top 15,000 romanized Hindi words by score
    top_words = sorted(scores.items(), key=lambda kv: (-kv[1], kv[0]))[:15000]
    hi_out = HERE / "hinglish_freq.tsv"
    with hi_out.open("w", encoding="utf-8") as f:
        f.write("# word\tzipf\n")
        for w, z in top_words:
            f.write(f"{w}\t{z:.2f}\n")

    # Add conversational bigrams
    for w1, w2, c in CONVERSATIONAL_BIGRAMS:
        bigram_counts[(w1, w2)] = max(bigram_counts[(w1, w2)], c)

    # Keep bigrams with count >= 2, capped at top 25,000
    top_bg = [
        (w1, w2, c)
        for (w1, w2), c in bigram_counts.most_common(25000)
        if c >= 2
    ]
    bg_out = HERE / "hinglish_bigrams.tsv"
    with bg_out.open("w", encoding="utf-8") as f:
        f.write("# w1\tw2\tcount\n")
        for w1, w2, c in top_bg:
            f.write(f"{w1}\t{w2}\t{c}\n")

    print(
        f"Dakshina rows={n_rows} -> {hi_out.name}: {len(top_words)} words "
        f"({hi_out.stat().st_size/1024:.1f} KB), {bg_out.name}: {len(top_bg)} bigrams "
        f"({bg_out.stat().st_size/1024:.1f} KB)"
    )


def build_english() -> None:
    try:
        from wordfreq import top_n_list, zipf_frequency
    except ImportError:
        print("wordfreq not installed in this Python; run with voice/.venv/bin/python --en-only", file=sys.stderr)
        return

    words = top_n_list("en", 25000)
    en_out = HERE / "en_freq.tsv"
    kept = 0
    with en_out.open("w", encoding="utf-8") as f:
        f.write("# word\tzipf\n")
        for w in words:
            wl = w.lower()
            if not re.fullmatch(r"[a-z]+(?:'[a-z]+)?", wl):
                continue
            z = zipf_frequency(wl, "en")
            if z < 2.2:
                continue
            f.write(f"{wl}\t{z:.2f}\n")
            kept += 1
    print(f"{en_out.name}: {kept} words ({en_out.stat().st_size/1024:.1f} KB)")


def main() -> None:
    if "--en-only" in sys.argv:
        build_english()
        return
    if "--hi-only" in sys.argv:
        parquet = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("/tmp/dakshina_hi.parquet")
        build_hinglish(parquet)
        return
    parquet = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/tmp/dakshina_hi.parquet")
    build_hinglish(parquet)
    build_english()


if __name__ == "__main__":
    main()
