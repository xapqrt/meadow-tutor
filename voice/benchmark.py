"""Benchmark local MLX TTS and STT candidates in isolated subprocesses.

Measures:
  TTS: model load time, time-to-first-audio (TTFA) for a 15-word sentence,
       real-time factor (RTF = gen_time / audio_duration), peak RSS (MB), sample rate.
  STT: model load time, transcribe latency, RTF, peak RSS (MB), transcript, word timestamps.
"""
from __future__ import annotations

import json
import os
import resource
import subprocess
import sys
import time
from pathlib import Path

TTS_SENTENCE = (
    "At equilibrium, the forward and reverse reaction rates become equal, so concentrations stay constant."
)  # 15 words


def peak_rss_mb() -> float:
    # On macOS ru_maxrss is in bytes
    ru = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return round(ru / (1024 * 1024), 1) if sys.platform == "darwin" else round(ru / 1024, 1)


def bench_tts_one(model_id: str, voice: str | None = None, out_wav: str | None = None, stream: bool = True) -> dict:
    import mlx.core as mx
    import numpy as np
    import soundfile as sf
    from mlx_audio.tts.utils import load_model

    t_load0 = time.perf_counter()
    model = load_model(model_id)
    load_s = time.perf_counter() - t_load0

    def run_gen(text: str, use_stream: bool):
        t0 = time.perf_counter()
        ttfa = None
        chunks = []
        sr = 24000
        kw = {"text": text}
        if voice:
            kw["voice"] = voice
        if use_stream:
            kw["stream"] = True
            kw["streaming_interval"] = 0.5
        if "qwen3-tts" in model_id.lower():
            kw.pop("voice", None)
            kw["speaker"] = voice or "ryan"
            kw["language"] = "english"
            gen = model.generate_custom_voice(**kw) if hasattr(model, "generate_custom_voice") else model.generate(**kw)
        elif "ming" in model_id.lower():
            kw["lang_code"] = "en"
            gen = model.generate(**kw)
        else:
            kw["lang_code"] = "a"
            gen = model.generate(**kw)
        for res in gen:
            if ttfa is None:
                ttfa = time.perf_counter() - t0
            arr = np.asarray(res.audio, dtype=np.float32).reshape(-1)
            sr = int(getattr(res, "sample_rate", sr) or sr)
            chunks.append(arr)
        total = time.perf_counter() - t0
        audio = np.concatenate(chunks) if chunks else np.zeros(0, dtype=np.float32)
        return ttfa or total, total, audio, sr

    # Warm-up (JIT/Metal kernels compile on first call)
    _ = run_gen("Hello there.", stream)
    mx.clear_cache()

    # Measured run (average of 2 non-stream or stream runs)
    runs = []
    audio_out, sr_out = None, 24000
    for use_s in ([True, False] if stream else [False]):
        try:
            ttfa, total, audio, sr = run_gen(TTS_SENTENCE, use_s)
            dur = len(audio) / sr if sr else 0.0
            rtf = (total / dur) if dur > 0 else 0.0
            runs.append({
                "stream": use_s,
                "ttfa_ms": round(ttfa * 1000, 1),
                "total_ms": round(total * 1000, 1),
                "audio_s": round(dur, 2),
                "rtf": round(rtf, 3),
                "sample_rate": sr,
            })
            audio_out, sr_out = audio, sr
        except Exception as e:
            runs.append({"stream": use_s, "error": str(e)})

    if out_wav and audio_out is not None and len(audio_out) > 0:
        sf.write(out_wav, audio_out, sr_out)

    speakers = []
    for attr in ("get_supported_speakers", "supported_speakers"):
        v = getattr(model, attr, None)
        if callable(v):
            try:
                speakers = list(v())
            except Exception:
                pass
        elif isinstance(v, (list, tuple)):
            speakers = list(v)
        if speakers:
            break

    return {
        "kind": "tts",
        "model": model_id,
        "voice": voice,
        "load_s": round(load_s, 2),
        "peak_rss_mb": peak_rss_mb(),
        "runs": runs,
        "speakers": speakers[:20],
    }


def bench_stt_one(model_id: str, wav_path: str) -> dict:
    import mlx.core as mx
    import numpy as np
    import soundfile as sf
    from mlx_audio.stt.utils import load_model

    audio, sr = sf.read(wav_path, dtype="float32")
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    dur = len(audio) / sr

    t_load0 = time.perf_counter()
    model = load_model(model_id)
    load_s = time.perf_counter() - t_load0

    # Warm-up
    _ = model.generate(wav_path)
    mx.clear_cache()

    times = []
    text = ""
    words = []
    for _ in range(2):
        t0 = time.perf_counter()
        res = model.generate(wav_path)
        dt = time.perf_counter() - t0
        times.append(dt)
        text = getattr(res, "text", str(res))
        sents = getattr(res, "sentences", None) or []
        words = []
        for s in sents:
            for t in getattr(s, "tokens", []) or []:
                words.append({"w": getattr(t, "text", "").strip(), "start": round(float(getattr(t, "start", 0.0)), 2), "end": round(float(getattr(t, "end", 0.0)), 2)})
        if not words and getattr(res, "segments", None):
            for seg in res.segments:
                if isinstance(seg, dict) and seg.get("words"):
                    for w in seg["words"]:
                        words.append({"w": w.get("word", "").strip(), "start": round(float(w.get("start", 0)), 2), "end": round(float(w.get("end", 0)), 2)})

    avg_s = sum(times) / len(times)
    return {
        "kind": "stt",
        "model": model_id,
        "load_s": round(load_s, 2),
        "audio_s": round(dur, 2),
        "transcribe_ms": round(avg_s * 1000, 1),
        "rtf": round(avg_s / dur, 3) if dur > 0 else 0.0,
        "peak_rss_mb": peak_rss_mb(),
        "text": text.strip(),
        "n_words": len(words),
        "words_sample": words[:8],
        "res_type": type(res).__name__,
    }


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "tts":
        model_id = sys.argv[2]
        voice = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] != "-" else None
        out_wav = sys.argv[4] if len(sys.argv) > 4 else None
        print(json.dumps(bench_tts_one(model_id, voice, out_wav)))
    elif mode == "stt":
        print(json.dumps(bench_stt_one(sys.argv[2], sys.argv[3])))
    else:
        raise SystemExit(f"unknown mode: {mode}")
