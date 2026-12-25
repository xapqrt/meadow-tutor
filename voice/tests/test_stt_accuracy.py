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
    assert "roman script" in prompt.lower()
    # Primers must never contain echo-prone meta words like "english" or "hinglish"
    assert "english" not in prompt.lower()
    assert "hinglish" not in prompt.lower()


def test_context_prompt_fallback_estimator_stays_bounded():
    huge_terms = [f"EquilibriumReactionConstant{i}" for i in range(200)]
    prompt = stt_context.build_initial_prompt(huge_terms, max_tokens=180)
    assert stt_context.count_tokens(prompt) <= 180
    assert len(prompt) < 180 * 4


def test_context_prompt_english_hint_uses_english_primer():
    prompt = stt_context.build_initial_prompt(["Kc", "Kp", "Le Chatelier"], lang_hint="en")
    assert "english" not in prompt.lower()
    assert "hinglish" not in prompt.lower()
    assert "chemistry" in prompt.lower()
    assert "Kc" in prompt
    assert "Le Chatelier" in prompt


def test_primers_exclude_echo_prone_language_labels():
    for p in (stt_context.HINGLISH_STYLE_PRIMER, stt_context.ENGLISH_STYLE_PRIMER):
        low = p.lower()
        assert "english" not in low
        assert "hinglish" not in low


def test_has_enough_speech_filters_silence_noise_and_short_clicks():
    import numpy as np
    import server

    sr = 16000
    rng = np.random.default_rng(7)

    def _to_pcm(arr: np.ndarray) -> bytes:
        return (np.clip(arr, -1.0, 1.0) * 32767.0).astype("<i2").tobytes()

    # Digital silence, quiet noise, hum, short click + 2s silence -> rejected
    assert not server.has_enough_speech(_to_pcm(np.zeros(sr * 2, dtype=np.float32)))[0]
    assert not server.has_enough_speech(_to_pcm(rng.normal(0.0, 0.003, sr * 2).astype(np.float32)))[0]
    click = np.zeros(int(sr * 2.2), dtype=np.float32)
    click[int(sr * 0.2):int(sr * 0.24)] = 0.08 * np.sin(np.linspace(0, 16 * np.pi, int(sr * 0.04)))
    assert not server.has_enough_speech(_to_pcm(click))[0]

    # Real speech wav from eval corpus -> accepted
    import wave
    sample = next(Path(VOICE_DIR / "eval" / "wavs").rglob("*.wav"), None)
    if sample is not None:
        with wave.open(str(sample), "rb") as wf:
            pcm = wf.readframes(wf.getnframes())
        ok, stats = server.has_enough_speech(pcm)
        assert ok, f"real speech rejected: {stats}"


def test_hallucination_filters_reject_noise_loops_prompt_echo_and_fillers():
    import server

    prompt = stt_context.build_initial_prompt(["Kc", "Kp", "Kx", "NH3"])

    # Segment quality gates
    assert server.hallucination_reason("some words", 1.5, 0.06, avg_logprob=-1.4) == "low_logprob"
    assert server.hallucination_reason("some words", 1.5, 0.06, no_speech_prob=0.92) == "no_speech"
    assert server.hallucination_reason("some words", 1.5, 0.06, no_speech_prob=0.70, avg_logprob=-0.6) == "no_speech"
    assert server.hallucination_reason("some words", 1.5, 0.06, compression_ratio=2.8) == "high_compression"

    # Repetition loops (seen in real data/voice-server.log!)
    assert server.hallucination_reason(
        "Kp, Kx, Kx, Kx, Kx, Kx, Kx, Kx, Kx, Kx", 5.66, 0.05
    ) == "repetition"
    assert server.hallucination_reason("Okay. Okay.", 3.27, 0.02) == "repetition"
    assert server.hallucination_reason("ba ba ba ba ba ba", 2.0, 0.05) == "repetition"

    # Prompt echoes (seen in silence repro!)
    assert server.hallucination_reason(
        "hir se batao kaise nikalte hain, mein aur kiwaa, ba ba ba ba", 2.0, 0.05, prompt=prompt
    ) in {"repetition", "prompt_echo"}
    assert server.hallucination_reason("Roman script conversation", 1.2, 0.02, prompt=prompt) == "prompt_echo"

    # Filler-only and echo-label outputs always dropped
    assert server.hallucination_reason("um uh hmm", 1.5, 0.08) == "filler_only"
    assert server.hallucination_reason("English", 1.5, 0.08) == "filler_only"
    assert server.hallucination_reason("Okay, okay, English", 1.5, 0.08) in {"repetition", "hallucination_phrase", "filler_only"}

    # Classic hallucination phrases dropped on low energy / low confidence
    assert server.hallucination_reason("Thank you.", 1.5, 0.012) == "hallucination_phrase"
    assert server.hallucination_reason("Okay.", 1.5, 0.012) == "hallucination_phrase"
    assert server.hallucination_reason("All right.", 2.22, 0.012) == "hallucination_phrase"
    assert server.hallucination_reason("Ask.", 2.22, 0.012) == "hallucination_phrase"
    # Real clear speech saying "Okay." or "What is Kc?" is kept
    assert server.hallucination_reason("Okay.", 0.8, 0.08, avg_logprob=-0.2, voiced_ms=420) is None
    assert server.hallucination_reason("What is the equilibrium constant Kc?", 3.0, 0.08, avg_logprob=-0.2, voiced_ms=2000) is None


def test_stt_ws_handles_multiple_turns_and_drops_short_click(monkeypatch):
    import json
    import wave
    import numpy as np
    from fastapi.testclient import TestClient
    import server

    if not any(Path(VOICE_DIR / "eval" / "wavs").rglob("*.wav")):
        pytest.skip("fixture missing: voice/eval/wavs empty (generate_wavs.py needs macOS say)")
    sample = sorted(Path(VOICE_DIR / "eval" / "wavs").rglob("*.wav"))[0]
    with wave.open(str(sample), "rb") as wf:
        speech_pcm = wf.readframes(wf.getnframes())
    # Clip to ~1.0s of real speech
    speech_pcm = speech_pcm[: 16000 * 2]
    click_arr = np.zeros(int(16000 * 0.2), dtype=np.float32)
    click_arr[160:640] = 0.08 * np.sin(np.linspace(0, 12 * np.pi, 480))
    click_pcm = (click_arr * 32767.0).astype("<i2").tobytes()
    silence_pcm = b"\x00" * (640 * 50)  # 1.0s silence
    frame_bytes = 640

    calls = []

    def fake_transcribe(pcm_bytes, *, word_timestamps=False, **kw):
        calls.append(len(pcm_bytes))
        if not server.has_enough_speech(pcm_bytes)[0]:
            return {"text": "", "raw_text": "", "words": [], "duration_s": 0.0, "drop_reason": "insufficient_speech"}
        idx = sum(1 for _ in calls)
        text = f"what is equilibrium constant number {idx}?"
        return {"text": text, "raw_text": text, "words": [{"w": w, "start": i * 0.2, "end": i * 0.2 + 0.15} for i, w in enumerate(text.split())], "duration_s": 1.0}

    monkeypatch.setattr(server.engine, "_stt_model", object())
    monkeypatch.setattr(server.engine, "transcribe_sync", fake_transcribe)

    def send_frames(ws, data: bytes):
        for i in range(0, len(data), frame_bytes):
            ws.send_bytes(data[i:i + frame_bytes])

    def drain_finals(ws, expected: int = 1):
        finals = []
        # Send enough trailing silence to cross EoT (~2.0s max)
        for _ in range(110):
            ws.send_bytes(b"\x00" * frame_bytes)
        while len(finals) < expected:
            ev = json.loads(ws.receive_text())
            assert ev.get("type") != "error", ev
            if ev.get("type") == "final":
                finals.append(ev["text"])
        return finals

    client = TestClient(server.app)
    with client.websocket_connect("/stt") as ws:
        # Turn 1
        send_frames(ws, speech_pcm)
        f1 = drain_finals(ws, 1)
        assert len(f1) == 1

        # Noise click + silence should produce no final and keep socket alive
        send_frames(ws, click_pcm)
        send_frames(ws, silence_pcm)

        # Turn 2
        send_frames(ws, speech_pcm)
        f2 = drain_finals(ws, 1)
        assert len(f2) == 1

        # Turn 3
        send_frames(ws, speech_pcm)
        f3 = drain_finals(ws, 1)
        assert len(f3) == 1
        assert len({f1[0], f2[0], f3[0]}) == 3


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


def test_short_confirmations_are_kept_unless_whisper_doubts_speech():
    import server
    for t in ("Okay.", "Yeah.", "Thank you.", "Got it."):
        assert server.hallucination_reason(t, 0.6, 0.012, voiced_ms=300, avg_logprob=-0.2, no_speech_prob=0.05) is None
    assert server.hallucination_reason("Okay.", 0.6, 0.004, voiced_ms=120, avg_logprob=-0.9, no_speech_prob=0.7) is not None
