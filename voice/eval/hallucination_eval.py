"""Evaluate voice/server.py STT hallucination resistance on 10 non-student clips.

Generates (deterministically in /tmp or --out-dir):
  1. digital silence (2.0 s)
  2. digital silence (5.0 s)
  3. quiet white room noise (-50 dBFS, 2.5 s)
  4. moderate room noise / fan hum (-42 dBFS, 3.0 s)
  5. low-frequency AC hum (60 Hz + 120 Hz, -40 dBFS, 2.5 s)
  6. single click/bump + 2.0 s silence (reproduces 2.22 s eot_max log signature)
  7. short cough/breath-like noise burst (120 ms) + 2.0 s silence
  8. TTS teacher voice played back at very low volume (2% amplitude, 3.0 s)
  9. TTS teacher voice played back at low volume (5% amplitude, 3.0 s)
 10. TTS teacher voice with room noise (3% amplitude + noise, 3.0 s)

Expects NO final transcript (empty text) for every clip.
"""
from __future__ import annotations

import argparse
import json
import sys
import wave
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
VOICE_DIR = HERE.parent
if str(VOICE_DIR) not in sys.path:
    sys.path.insert(0, str(VOICE_DIR))

import server  # noqa: E402

SR = 16000


def _write_wav(path: Path, samples: np.ndarray) -> bytes:
    clipped = np.clip(samples.astype(np.float32), -1.0, 1.0)
    pcm16 = (clipped * 32767.0).astype("<i2")
    raw = pcm16.tobytes()
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(raw)
    return raw


def _resample_linear(audio: np.ndarray, src_sr: int, dst_sr: int) -> np.ndarray:
    if src_sr == dst_sr or audio.size == 0:
        return audio.astype(np.float32)
    n_out = max(1, int(round(audio.size * dst_sr / src_sr)))
    x_old = np.linspace(0.0, 1.0, audio.size, endpoint=False)
    x_new = np.linspace(0.0, 1.0, n_out, endpoint=False)
    return np.interp(x_new, x_old, audio).astype(np.float32)


def _synth_tts_clip(text: str) -> np.ndarray:
    import base64

    res = server.engine.synthesize_sync(text, voice_id="af_heart")
    pcm_bytes = base64.b64decode(res["audio"])
    arr = np.frombuffer(pcm_bytes, dtype="<i2").astype(np.float32) / 32768.0
    sr_in = int(res.get("sampleRate") or 24000)
    return _resample_linear(arr, sr_in, SR)[: SR * 3]


def generate_clips(out_dir: Path) -> list[tuple[str, Path, bytes]]:
    rng = np.random.default_rng(42)
    tts_audio = _synth_tts_clip(
        "Watch the lab on screen when reactants are crowded the forward traffic is fast."
    )
    if tts_audio.size < SR * 2:
        # Pad defensively if short
        tts_audio = np.pad(tts_audio, (0, SR * 2 - tts_audio.size))
    peak = float(np.max(np.abs(tts_audio))) or 1.0
    tts_norm = tts_audio / peak

    # 120 ms noise burst (breath/desk bump)
    burst = rng.normal(0.0, 0.03, int(SR * 0.12)).astype(np.float32)
    # 20 ms click
    click = np.zeros(int(SR * 2.2), dtype=np.float32)
    click[int(SR * 0.2) : int(SR * 0.22)] = 0.08 * np.sin(np.linspace(0, 8 * np.pi, int(SR * 0.02)))
    # 120 ms burst + 2.0 s silence
    breath = np.concatenate([np.zeros(int(SR * 0.2), dtype=np.float32), burst, np.zeros(int(SR * 2.0), dtype=np.float32)])
    # 60 Hz + 120 Hz hum
    t_hum = np.arange(int(SR * 2.5), dtype=np.float32) / SR
    hum = 0.008 * np.sin(2 * np.pi * 60 * t_hum) + 0.005 * np.sin(2 * np.pi * 120 * t_hum)

    specs = [
        ("01_silence_2s", np.zeros(int(SR * 2.0), dtype=np.float32)),
        ("02_silence_5s", np.zeros(int(SR * 5.0), dtype=np.float32)),
        ("03_room_noise_quiet", rng.normal(0.0, 0.003, int(SR * 2.5)).astype(np.float32)),
        ("04_room_noise_mod", rng.normal(0.0, 0.008, int(SR * 3.0)).astype(np.float32)),
        ("05_ac_hum_60hz", hum.astype(np.float32)),
        ("06_click_then_silence", click),
        ("07_breath_then_silence", breath),
        ("08_tts_echo_2pct", (tts_norm * 0.02).astype(np.float32)),
        ("09_tts_echo_5pct", (tts_norm * 0.05).astype(np.float32)),
        ("10_tts_echo_noisy", (tts_norm * 0.03 + rng.normal(0.0, 0.004, tts_norm.size)).astype(np.float32)),
    ]

    out: list[tuple[str, Path, bytes]] = []
    for name, arr in specs:
        p = out_dir / f"{name}.wav"
        raw = _write_wav(p, arr)
        out.append((name, p, raw))
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out-dir", type=Path, default=Path("/tmp/jee_hallu_eval"))
    ap.add_argument("--label", default="hallu")
    ap.add_argument("--json-out", type=Path, default=None)
    args = ap.parse_args()

    server.engine.warm_stt_sync()
    clips = generate_clips(args.out_dir)

    results = []
    hallucinations = 0
    # Use realistic JEE chapter terms (Chemical Equilibrium) just like live voice mode
    ctx_terms = [
        "Kc", "Kp", "Qc", "Kx", "Keq", "NH3", "N2O4",
        "Le Chatelier's Principle", "Van't Hoff Equation", "ICE",
    ]
    for name, path, pcm in clips:
        arr = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
        rms = float(np.sqrt(np.mean(arr * arr))) if arr.size else 0.0
        res = server.engine.transcribe_sync(
            pcm,
            word_timestamps=True,
            context_terms=ctx_terms,
            post_correct=True,
        )
        text = (res.get("text") or "").strip()
        ok = text == ""
        if not ok:
            hallucinations += 1
        row = {
            "clip": name,
            "rms": round(rms, 5),
            "duration_s": round(arr.size / SR, 2),
            "text": text,
            "raw_text": res.get("raw_text", ""),
            "avg_logprob": res.get("avg_logprob"),
            "drop_reason": res.get("drop_reason"),
            "passed": ok,
        }
        results.append(row)
        status = "PASS (empty)" if ok else f"FAIL hallucinated={text!r}"
        print(f"  {name:24s} rms={rms:.5f}  {status}  drop={row['drop_reason']}  logprob={row['avg_logprob']}")

    summary = {
        "label": args.label,
        "total": len(results),
        "passed": len(results) - hallucinations,
        "hallucinations": hallucinations,
        "items": results,
    }
    print(f"\n[{args.label}] {summary['passed']}/{summary['total']} clean (hallucinations={hallucinations})")
    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return 0 if hallucinations == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
