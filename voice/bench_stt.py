"""Benchmark multilingual MLX STT models on English and Hinglish WAVs."""
from __future__ import annotations

import json
import resource
import sys
import time
from pathlib import Path

import mlx.core as mx
import soundfile as sf
from mlx_audio.stt.utils import load_model

sys.path.insert(0, str(Path(__file__).resolve().parent))
import hinglish  # noqa: E402

INITIAL_PROMPT = (
    "Hinglish JEE tutor conversation in Roman script (English letters only): "
    "Yaar ye Kc wala formula samajh nahi aaya, Q aur K mein kya difference hai? "
    "Equilibrium constant, Le Chatelier principle, reaction quotient."
)


def peak_rss_mb() -> float:
    ru = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return round(ru / (1024 * 1024), 1) if sys.platform == "darwin" else round(ru / 1024, 1)


def main():
    model_id = sys.argv[1]
    wavs = sys.argv[2:]
    t_l0 = time.perf_counter()
    model = load_model(model_id)
    if getattr(model, "_processor", None) is None and "whisper" in model_id.lower():
        from huggingface_hub import hf_hub_download
        from transformers import WhisperProcessor
        proc_repo = "openai/whisper-large-v3-turbo" if "turbo" in model_id.lower() else "openai/whisper-large-v3"
        model._processor = WhisperProcessor.from_pretrained(proc_repo)
        try:
            gc = json.loads(Path(hf_hub_download(proc_repo, "generation_config.json")).read_text())
            if gc.get("alignment_heads"):
                model.set_alignment_heads(gc["alignment_heads"])
        except Exception:
            pass
    load_s = round(time.perf_counter() - t_l0, 2)

    results = []
    # Warm-up on first wav
    _ = model.generate(wavs[0], word_timestamps=True, initial_prompt=INITIAL_PROMPT)
    mx.clear_cache()

    for w in wavs:
        audio, sr = sf.read(w, dtype="float32")
        if audio.ndim > 1:
            audio = audio.mean(axis=1)
        dur = len(audio) / sr
        t0 = time.perf_counter()
        res = model.generate(w, word_timestamps=True, initial_prompt=INITIAL_PROMPT)
        dt = time.perf_counter() - t0
        raw_text = (getattr(res, "text", str(res)) or "").strip()
        roman = hinglish.to_roman_hinglish(raw_text)
        n_words = 0
        sample_words = []
        for seg in getattr(res, "segments", None) or []:
            if isinstance(seg, dict):
                for wd in seg.get("words") or []:
                    n_words += 1
                    if len(sample_words) < 6:
                        sample_words.append({
                            "w": hinglish.to_roman_hinglish(str(wd.get("word", "")).strip()),
                            "start": round(float(wd.get("start", 0.0)), 2),
                            "end": round(float(wd.get("end", 0.0)), 2),
                        })
        results.append({
            "wav": Path(w).name,
            "audio_s": round(dur, 2),
            "ms": round(dt * 1000, 1),
            "rtf": round(dt / dur, 3) if dur > 0 else 0.0,
            "raw_text": raw_text,
            "roman_text": roman,
            "is_hinglish": hinglish.is_hinglish(roman),
            "n_words": n_words,
            "words_sample": sample_words,
        })

    print(json.dumps({
        "model": model_id,
        "load_s": load_s,
        "peak_rss_mb": peak_rss_mb(),
        "results": results,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
