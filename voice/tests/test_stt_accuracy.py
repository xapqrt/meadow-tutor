"""Unit tests for Hinglish phonetic normalizer, post-corrector, canonicalizer, and context builder."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

VOICE_DIR = Path(__file__).resolve().parents[1]
if str(VOICE_DIR) not in sys.path:
    sys.path.insert(0, str(VOICE_DIR))

import context as stt_context  # noqa: E402
import lexicon_correct as lc  # noqa: E402


@pytest.fixture(scope="module")
def corrector() -> lc.HinglishCorrector:
    c = lc.HinglishCorrector()
    c.load()
    return c


# ---------------- phonetic_key ----------------

def test_phonetic_key_normalizes_hinglish_variants():
    assert lc.phonetic_key("phir") == lc.phonetic_key("fir")
    assert lc.phonetic_key("wala") == lc.phonetic_key("vaala")
    assert lc.phonetic_key("zyada") == lc.phonetic_key("jyada")
    assert lc.phonetic_key("theek") == lc.phonetic_key("thik")
    assert lc.phonetic_key("khabar") == lc.phonetic_key("kabar")
    assert lc.phonetic_key("bhaag") == lc.phonetic_key("baag")
    assert lc.phonetic_key("dhoop") == lc.phonetic_key("dup")
    assert lc.phonetic_key("nahin") == lc.phonetic_key("nahi")
    assert lc.phonetic_key("samajh") == lc.phonetic_key("samaj")
    assert lc.phonetic_key("aaaya") == lc.phonetic_key("aya")
    assert lc.phonetic_key("nh3") == "nh3"


# ---------------- spelling canonicalizer ----------------

def test_canonicalize_variants_and_preserves_homographs_and_case():
    assert lc.canonicalize_text("Nahin fir thik accha samaj!") == "Nahi phir theek achha samajh!"
    assert lc.canonicalize_text("Yeh woh kyu men kia?") == "Ye wo kyun mein kya?"
    # English homographs must NOT be rewritten to Hindi words
    assert lc.canonicalize_text("Tell me to say hi to him") == "Tell me to say hi to him"


# ---------------- candidate ranking & post-correction ----------------

def test_correct_samad_to_samajh_and_preserves_confident_naya(corrector: lc.HinglishCorrector):
    text = "Yaar ye Kc wala formula samad nahi naya, Q aur K mein kya difference hai?"
    word_infos = [
        {"w": "Yaar", "probability": 0.96},
        {"w": "ye", "probability": 0.94},
        {"w": "Kc", "probability": 0.95},
        {"w": "wala", "probability": 0.92},
        {"w": "formula", "probability": 0.95},
        {"w": "samad", "probability": 0.35},
        {"w": "nahi", "probability": 0.95},
        {"w": "naya,", "probability": 0.92},
        {"w": "Q", "probability": 0.96},
        {"w": "aur", "probability": 0.95},
        {"w": "K", "probability": 0.95},
        {"w": "mein", "probability": 0.94},
        {"w": "kya", "probability": 0.97},
        {"w": "difference", "probability": 0.98},
        {"w": "hai?", "probability": 0.96},
    ]
    out, corrs = corrector.correct(
        text,
        word_infos=word_infos,
        chapter_terms=["Kc", "Qc", "Kp", "Le Chatelier"],
    )
    assert "samajh" in out
    assert "samad" not in out
    # Confident valid word "naya" must NOT be changed
    assert "naya," in out
    assert any(c.original == "samad" and c.corrected == "samajh" for c in corrs)


def test_aliases_merge_spoken_symbols_and_jee_terms(corrector: lc.HinglishCorrector):
    out1, _ = corrector.correct("le chatlier principle mein k c aur k p nikalte hain")
    assert out1 == "Le Chatelier principle mein Kc aur Kp nikalte hain"

    out2, _ = corrector.correct("nh 3 ka partial pressure and n two o four")
    assert out2 == "NH3 ka partial pressure and N2O4"

    out3, _ = corrector.correct("van't off equation for i c e table")
    assert out3 == "van't Hoff equation for ICE table"


def test_confident_known_word_never_overwritten(corrector: lc.HinglishCorrector):
    text = "I think the pressure increases"
    wis = [{"w": w, "probability": 0.95} for w in text.split()]
    out, corrs = corrector.correct(text, word_infos=wis, chapter_terms=["enthalpy", "pressure"])
    assert out == text
    assert corrs == []


def test_chapter_term_boost_prefers_chapter_term(corrector: lc.HinglishCorrector):
    s_plain = corrector.score_candidate(
        "enthalpee", lc.phonetic_key("enthalpee"), "enthalpy", 4.0, is_chapter=False
    )
    s_chap = corrector.score_candidate(
        "enthalpee", lc.phonetic_key("enthalpee"), "enthalpy", 4.0, is_chapter=True
    )
    assert s_chap > s_plain


def test_gated_alias_does_not_corrupt_plain_english(corrector: lc.HinglishCorrector):
    # "queue" is only mapped to "Q" when low-conf or in chapter vocab
    wis = [{"w": w, "probability": 0.96} for w in ["wait", "in", "the", "queue", "please"]]
    out, _ = corrector.correct("wait in the queue please", word_infos=wis, chapter_terms=[])
    assert out == "wait in the queue please"


# ---------------- context prompt builder ----------------

def test_context_prompt_respects_max_tokens_and_deduplicates():
    class FakeTokenizer:
        def encode(self, text: str, add_special_tokens: bool = False):
            # Simple whitespace+punctuation pseudo-tokenizer
            return text.split()

    tok = FakeTokenizer()
    huge_terms = ["Kc", "kc", "Kp", "Le Chatelier", "NH3", "N2O4"] + [
        f"ThermodynamicConceptNumber{i}" for i in range(150)
    ]
    prompt = stt_context.build_initial_prompt(huge_terms, tokenizer=tok, max_tokens=60)
    assert len(tok.encode(prompt)) <= 60
    assert "Kc" in prompt
    assert prompt.lower().count("kc") == 1  # deduplicated
    assert "Hinglish" in prompt


def test_context_prompt_fallback_estimator_stays_bounded():
    huge_terms = [f"EquilibriumReactionConstant{i}" for i in range(200)]
    prompt = stt_context.build_initial_prompt(huge_terms, max_tokens=180)
    assert stt_context.count_tokens(prompt) <= 180
    assert len(prompt) < 180 * 4


def test_context_prompt_english_hint_uses_english_primer():
    prompt = stt_context.build_initial_prompt(["Kc", "Kp", "Le Chatelier"], lang_hint="en")
    assert "Indian English" in prompt
    assert "Kc" in prompt
    assert "Le Chatelier" in prompt


def test_tts_catalog_offers_only_english_kokoro_voices():
    import server
    voices = server.public_voices("mlx-community/Kokoro-82M-bf16")
    ids = [v["id"] for v in voices]
    assert ids == ["af_heart", "am_michael", "bf_emma", "bm_george"]
    assert "hf_alpha" not in ids
    assert "hm_omega" not in ids
    assert server.resolve_voice("mlx-community/Kokoro-82M-bf16", "hf_alpha")["id"] == "af_heart"
    assert server.resolve_voice("mlx-community/Kokoro-82M-bf16", None)["id"] == "af_heart"


def test_hinglish_module_removed_tts_devanagari_helper():
    import hinglish
    assert not hasattr(hinglish, "roman_to_devanagari_for_tts")
    # STT transliteration still works
    assert hinglish.to_roman_hinglish("नहीं") == "nahi"


def test_corrector_guards_against_hyphen_and_digit_corruption(corrector: lc.HinglishCorrector):
    # Hyphenated fragments must not collapse into unrelated words ("q-or" != "for")
    out1, _ = corrector.correct("q-or q-me kya difference hai", chapter_terms=["Qc", "Kc"])
    assert "for" not in out1.lower().split()
    assert "q-or" in out1.lower()
    # Accidental digit-letter token ("Ho2" from "ho to") must not become "SO2"
    out2, _ = corrector.correct("Qc less than Kc Ho2 forward reaction", chapter_terms=["SO2", "Kc", "Qc"])
    assert "SO2" not in out2
    assert "Ho2" in out2
    # Greek delta and common JEE spoken/typo aliases still fix cleanly
    out3, _ = corrector.correct("relation between Kpp, Kc, and ΔRNG for N204 and i-stable")
    assert "Kp," in out3
    assert "delta n g" in out3
    assert "N2O4" in out3
    assert "ICE table" in out3
