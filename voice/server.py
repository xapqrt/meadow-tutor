"""Local MLX voice server for JEE Tutor live voice mode.

Serves the HTTP and WebSocket endpoints expected by `backend/app/voicelive.py`:
- `GET  /health`  -> readiness status, default TTS/STT models, voices, models
- `GET  /voices`  -> available voices for the default (or requested) TTS model
- `GET  /models`  -> available TTS models and their voices
- `POST /tts`     -> synthesize speech to base64 PCM16 LE mono + word timings
- `WS   /stt`     -> streaming 16 kHz PCM16 mono STT with VAD, romanized Hinglish,
                     word timestamps, semantic end-of-turn, and immediate `finalize`

Models are loaded lazily on first use and stay in memory until the parent
`VoiceManager` terminates this process after 5 idle minutes.
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import collections
import concurrent.futures
import json
import logging
import math
import os
import re
import sys
import threading
import time
from pathlib import Path
from typing import Any

import numpy as np
import uvicorn
import webrtcvad
from fastapi import FastAPI, Query, WebSocket, WebSocketDisconnect
from pydantic import BaseModel

# Ensure local helpers (eot.py, hinglish.py) are importable regardless of cwd
HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import context as stt_context  # noqa: E402
import eot  # noqa: E402
import hinglish  # noqa: E402
import lexicon_correct  # noqa: E402

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s voice-server: %(message)s",
)
log = logging.getLogger("voice-server")

# ---------------- Model & voice catalog ----------------

DEFAULT_TTS_MODEL = os.environ.get("JEE_TTS_MODEL", "mlx-community/Kokoro-82M-bf16")
DEFAULT_STT_MODEL = os.environ.get("JEE_STT_MODEL", "mlx-community/whisper-large-v3-turbo")

SAMPLE_RATE_STT = 16000
FRAME_MS = 20
FRAME_SAMPLES = SAMPLE_RATE_STT * FRAME_MS // 1000  # 320 samples
FRAME_BYTES = FRAME_SAMPLES * 2  # 640 bytes PCM16 LE mono

# Prompt Whisper to emit romanized Hinglish (Latin script) with JEE terminology.
STT_INITIAL_PROMPT = stt_context.HINGLISH_STYLE_PRIMER
# Tunable defaults (from 120-clip eval ablations: language="hi" matched/beat auto on all
# 4 Indian voices while saving ~978 ms/utterance by skipping language detection).
# Set JEE_STT_LANG=auto to re-enable Whisper auto-detection.
_ENV_STT_LANG = os.environ.get("JEE_STT_LANG", "hi").strip().lower()
DEFAULT_STT_LANGUAGE: str | None = None if _ENV_STT_LANG in ("", "auto", "none") else _ENV_STT_LANG
DEFAULT_STT_TEMPERATURE: float | tuple[float, ...] = 0.0

# Common Whisper hallucinations on tiny/quiet clips
_HALLUCINATION_RE = re.compile(
    r"^(?:\s*|\.+|\[.*\]|\(.*\)|thank you\.?|thanks for watching\.?|bye\.?|you\.?|"
    r"subtitles by.*|mbc.*|amara\.org.*)$",
    re.IGNORECASE,
)

MODEL_CATALOG: list[dict[str, Any]] = [
    {
        "id": "mlx-community/Kokoro-82M-bf16",
        "label": "Kokoro 82M (Fast, English)",
        "family": "kokoro",
        "default_voice": "af_heart",
        "voices": [
            {"id": "af_heart", "label": "Heart (US Female)", "lang": "en-us", "lang_code": "a"},
            {"id": "am_michael", "label": "Michael (US Male)", "lang": "en-us", "lang_code": "a"},
            {"id": "bf_emma", "label": "Emma (UK Female)", "lang": "en-gb", "lang_code": "b"},
            {"id": "bm_george", "label": "George (UK Male)", "lang": "en-gb", "lang_code": "b"},
        ],
    },
    {
        "id": "mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-8bit",
        "label": "Qwen3-TTS 0.6B 8-bit (English)",
        "family": "qwen3_tts",
        "default_voice": "ryan",
        "voices": [
            {"id": "ryan", "label": "Ryan (English Male)", "lang": "en", "speaker": "ryan"},
            {"id": "aiden", "label": "Aiden (English Male)", "lang": "en", "speaker": "aiden"},
            {"id": "serena", "label": "Serena (English Female)", "lang": "en", "speaker": "serena"},
            {"id": "vivian", "label": "Vivian (English Female)", "lang": "en", "speaker": "vivian"},
            {"id": "eric", "label": "Eric (English Male)", "lang": "en", "speaker": "eric"},
            {"id": "dylan", "label": "Dylan (English Male)", "lang": "en", "speaker": "dylan"},
        ],
    },
]

_MODEL_BY_ID: dict[str, dict[str, Any]] = {m["id"]: m for m in MODEL_CATALOG}
# Friendly short aliases accepted from clients or env vars
_MODEL_ALIASES: dict[str, str] = {
    "kokoro": "mlx-community/Kokoro-82M-bf16",
    "qwen3": "mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-8bit",
    "qwen3-tts": "mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-8bit",
}


def resolve_model_id(model_id: str | None) -> str:
    if not model_id:
        return DEFAULT_TTS_MODEL
    if model_id in _MODEL_BY_ID:
        return model_id
    alias = _MODEL_ALIASES.get(model_id.lower())
    if alias:
        return alias
    return DEFAULT_TTS_MODEL


def resolve_voice(model_id: str, voice_id: str | None) -> dict[str, Any]:
    meta = _MODEL_BY_ID[model_id]
    voices = meta["voices"]
    if voice_id:
        for v in voices:
            if v["id"] == voice_id:
                return v
        # Also allow Kokoro's other English voices if explicitly passed
        if meta["family"] == "kokoro" and re.fullmatch(r"[ab][fm]_[a-z]+", voice_id):
            return {"id": voice_id, "label": voice_id, "lang": "en-us" if voice_id[0] == "a" else "en-gb", "lang_code": voice_id[0]}
    default_id = meta["default_voice"]
    return next((v for v in voices if v["id"] == default_id), voices[0])


def public_voices(model_id: str | None = None) -> list[dict[str, Any]]:
    mid = resolve_model_id(model_id)
    return [
        {"id": v["id"], "label": v["label"], "lang": v.get("lang", "en"), "model": mid}
        for v in _MODEL_BY_ID[mid]["voices"]
    ]


def public_models() -> list[dict[str, Any]]:
    return [
        {
            "id": m["id"],
            "label": m["label"],
            "voices": public_voices(m["id"]),
        }
        for m in MODEL_CATALOG
    ]


def estimate_word_timings(text: str, duration_s: float) -> list[dict[str, Any]]:
    """Proportional per-word timestamps from character weights."""
    words = [w for w in text.split() if w.strip()]
    if not words or duration_s <= 0:
        return []
    weights = [max(1, len(re.sub(r"[^A-Za-z0-9]", "", w))) + 0.5 for w in words]
    total = sum(weights)
    t = 0.0
    out: list[dict[str, Any]] = []
    for w, wt in zip(words, weights):
        dt = duration_s * (wt / total)
        out.append({"w": w, "start": round(t, 2), "end": round(t + dt, 2)})
        t += dt
    return out


def float32_to_pcm16_b64(audio: np.ndarray) -> str:
    clipped = np.clip(audio.astype(np.float32, copy=False), -1.0, 1.0)
    pcm16 = (clipped * 32767.0).astype("<i2")
    return base64.b64encode(pcm16.tobytes()).decode("ascii")


def _is_hallucination(text: str, audio_s: float, rms: float) -> bool:
    s = (text or "").strip()
    if not s:
        return True
    if _HALLUCINATION_RE.match(s) and (audio_s < 1.2 or rms < 0.015):
        return True
    return False


# ---------------- Lazy MLX model engine ----------------

class MLXEngine:
    """Holds lazily loaded TTS & STT models behind a single MLX thread lock."""

    def __init__(self) -> None:
        self._mlx_lock = threading.Lock()
        self._tts_models: dict[str, Any] = {}
        self._stt_model: Any = None
        self._stt_loading = False
        # Dedicated single-worker executor so MLX GPU calls serialize cleanly
        self.executor = concurrent.futures.ThreadPoolExecutor(max_workers=1, thread_name_prefix="mlx")

    def _load_tts_locked(self, model_id: str) -> Any:
        if model_id in self._tts_models:
            return self._tts_models[model_id]
        from mlx_audio.tts.utils import load_model

        log.info("Loading TTS model: %s", model_id)
        t0 = time.perf_counter()
        model = load_model(model_id)
        self._tts_models[model_id] = model
        log.info("Loaded TTS model %s in %.2fs", model_id, time.perf_counter() - t0)
        return model

    def _load_stt_locked(self) -> Any:
        if self._stt_model is not None:
            return self._stt_model
        from mlx_audio.stt.utils import load_model

        log.info("Loading STT model: %s", DEFAULT_STT_MODEL)
        t0 = time.perf_counter()
        model = load_model(DEFAULT_STT_MODEL)
        if getattr(model, "_processor", None) is None and "whisper" in DEFAULT_STT_MODEL.lower():
            from huggingface_hub import hf_hub_download
            from transformers import WhisperProcessor

            proc_repo = os.environ.get(
                "JEE_STT_PROCESSOR",
                "openai/whisper-large-v3-turbo"
                if "turbo" in DEFAULT_STT_MODEL.lower()
                else "openai/whisper-large-v3",
            )
            log.info("Attaching WhisperProcessor from %s", proc_repo)
            model._processor = WhisperProcessor.from_pretrained(proc_repo)
            try:
                gc_path = hf_hub_download(proc_repo, "generation_config.json")
                gc = json.loads(Path(gc_path).read_text())
                if gc.get("alignment_heads"):
                    model.set_alignment_heads(gc["alignment_heads"])
            except Exception as e:
                log.warning("Could not load Whisper alignment_heads: %s", e)
        self._stt_model = model
        log.info("Loaded STT model %s in %.2fs", DEFAULT_STT_MODEL, time.perf_counter() - t0)
        return model

    def _get_stt_tokenizer(self) -> Any:
        model = self._stt_model
        if model is None:
            return None
        proc = getattr(model, "_processor", None)
        return getattr(proc, "tokenizer", None) if proc is not None else None

    def warm_stt_sync(self) -> None:
        with self._mlx_lock:
            model = self._load_stt_locked()
            # Preload lightweight lexicon (~0.2s, ~69 MB) while STT warms up
            try:
                lexicon_correct.get_corrector()
            except Exception as e:
                log.warning("Lexicon preload skipped: %s", e)
            # Tiny silent warm-up compiles Metal kernels once while the student is still speaking
            try:
                model.generate(
                    np.zeros(SAMPLE_RATE_STT // 2, dtype=np.float32),
                    word_timestamps=False,
                    initial_prompt=STT_INITIAL_PROMPT,
                    temperature=0.0,
                )
            except Exception as e:
                log.debug("STT warmup skipped: %s", e)

    def warm_tts_sync(self, model_id: str | None = None) -> None:
        mid = resolve_model_id(model_id)
        with self._mlx_lock:
            self._load_tts_locked(mid)

    def synthesize_sync(
        self,
        text: str,
        model_id: str | None = None,
        voice_id: str | None = None,
        rate: float = 1.0,
    ) -> dict[str, Any]:
        import mlx.core as mx

        mid = resolve_model_id(model_id)
        meta = _MODEL_BY_ID[mid]
        vinfo = resolve_voice(mid, voice_id)
        clean_text = (text or "").strip()
        if not clean_text:
            return {
                "audio": "",
                "sampleRate": 24000,
                "duration_s": 0.0,
                "words": [],
                "model": mid,
                "voice": vinfo["id"],
            }
        speed = max(0.6, min(2.0, float(rate or 1.0)))

        t0 = time.perf_counter()
        with self._mlx_lock:
            model = self._load_tts_locked(mid)
            chunks: list[np.ndarray] = []
            sr = 24000
            if meta["family"] == "kokoro":
                lc = vinfo.get("lang_code", "a")
                gen = model.generate(
                    text=clean_text,
                    voice=vinfo["id"],
                    lang_code=lc,
                    speed=speed,
                )
            elif meta["family"] == "qwen3_tts":
                speaker = vinfo.get("speaker", vinfo["id"])
                kw: dict[str, Any] = {
                    "text": clean_text,
                    "speaker": speaker,
                    "language": "english",
                }
                gen = (
                    model.generate_custom_voice(**kw)
                    if hasattr(model, "generate_custom_voice")
                    else model.generate(**kw)
                )
            else:
                gen = model.generate(text=clean_text, voice=vinfo["id"])

            for res in gen:
                arr = np.asarray(res.audio, dtype=np.float32).reshape(-1)
                if arr.size > 0:
                    chunks.append(arr)
                sr = int(getattr(res, "sample_rate", sr) or sr)
            mx.clear_cache()

        audio = np.concatenate(chunks) if chunks else np.zeros(0, dtype=np.float32)
        dur = len(audio) / sr if sr > 0 else 0.0
        dt_ms = (time.perf_counter() - t0) * 1000.0
        log.info(
            "TTS %s/%s (%.2fs audio) in %.0fms (RTF %.2f): %r",
            meta["family"],
            vinfo["id"],
            dur,
            dt_ms,
            (dt_ms / 1000.0 / dur) if dur > 0 else 0.0,
            clean_text[:60],
        )
        return {
            "audio": float32_to_pcm16_b64(audio) if audio.size > 0 else "",
            "sampleRate": sr,
            "duration_s": round(dur, 3),
            "words": estimate_word_timings(clean_text, dur),
            "model": mid,
            "voice": vinfo["id"],
        }

    def transcribe_sync(
        self,
        pcm_bytes: bytes,
        *,
        word_timestamps: bool = False,
        context_terms: list[str] | None = None,
        lang_hint: str | None = None,
        use_context: bool = True,
        post_correct: bool = False,
        use_bigram: bool = True,
        language: str | None = None,
        temperature: float | tuple[float, ...] | None = None,
        initial_prompt: str | None = None,
        prob_threshold: float = 0.72,
    ) -> dict[str, Any]:
        import mlx.core as mx

        if not pcm_bytes:
            return {"text": "", "raw_text": "", "words": [], "duration_s": 0.0, "post_correct_ms": 0.0, "corrections": []}

        samples_i16 = np.frombuffer(pcm_bytes, dtype="<i2")
        audio = samples_i16.astype(np.float32) / 32768.0
        dur = len(audio) / SAMPLE_RATE_STT
        rms = float(np.sqrt(np.mean(audio * audio))) if audio.size else 0.0

        use_lang = language if language is not None else DEFAULT_STT_LANGUAGE
        use_temp = temperature if temperature is not None else DEFAULT_STT_TEMPERATURE

        with self._mlx_lock:
            model = self._load_stt_locked()
            if initial_prompt is not None:
                prompt = initial_prompt
            elif use_context:
                prompt = stt_context.build_initial_prompt(
                    context_terms,
                    lang_hint=lang_hint,
                    tokenizer=self._get_stt_tokenizer(),
                )
            else:
                prompt = STT_INITIAL_PROMPT

            gen_kw: dict[str, Any] = {
                "word_timestamps": word_timestamps,
                "initial_prompt": prompt,
                "temperature": use_temp,
                "condition_on_previous_text": False,
                "no_speech_threshold": 0.6,
            }
            if use_lang:
                gen_kw["language"] = use_lang

            res = model.generate(audio, **gen_kw)
            mx.clear_cache()

        raw_text = (getattr(res, "text", str(res)) or "").strip()
        roman_text = hinglish.to_roman_hinglish(raw_text).strip()
        if _is_hallucination(roman_text, dur, rms):
            return {"text": "", "raw_text": raw_text, "words": [], "duration_s": round(dur, 3), "post_correct_ms": 0.0, "corrections": []}

        words: list[dict[str, Any]] = []
        word_infos: list[dict[str, Any]] = []
        avg_logprobs: list[float] = []
        segs = getattr(res, "segments", None) or []
        for seg in segs:
            if not isinstance(seg, dict):
                continue
            alp = seg.get("avg_logprob")
            if alp is not None:
                try:
                    avg_logprobs.append(float(alp))
                except (TypeError, ValueError):
                    pass
            if word_timestamps:
                for wd in seg.get("words") or []:
                    w_raw = str(wd.get("word", "")).strip()
                    w_rom = hinglish.to_roman_hinglish(w_raw).strip()
                    if not w_rom:
                        continue
                    prob_val = wd.get("probability")
                    info: dict[str, Any] = {
                        "w": w_rom,
                        "start": round(float(wd.get("start", 0.0)), 2),
                        "end": round(float(wd.get("end", 0.0)), 2),
                    }
                    if prob_val is not None:
                        try:
                            info["probability"] = float(prob_val)
                        except (TypeError, ValueError):
                            pass
                    word_infos.append(info)
                    words.append({
                        "w": w_rom,
                        "start": info["start"],
                        "end": info["end"],
                    })

        avg_logprob = (sum(avg_logprobs) / len(avg_logprobs)) if avg_logprobs else None

        pp_ms = 0.0
        corrections: list[dict[str, Any]] = []
        if post_correct and roman_text:
            t_pp = time.perf_counter()
            corrector = lexicon_correct.get_corrector()
            roman_text, corrs = corrector.correct(
                roman_text,
                word_infos=word_infos or None,
                avg_logprob=avg_logprob,
                chapter_terms=context_terms,
                prob_threshold=prob_threshold,
                use_bigram=use_bigram,
                canonicalize=True,
            )
            pp_ms = (time.perf_counter() - t_pp) * 1000.0
            corrections = [
                {"orig": c.original, "new": c.corrected, "reason": c.reason, "prob": c.prob}
                for c in corrs
            ]
            # Keep word count/tokens loosely aligned for downstream signals
            if corrs and words:
                words = estimate_word_timings(roman_text, dur)

        if word_timestamps and not words and roman_text:
            words = estimate_word_timings(roman_text, dur)

        return {
            "text": roman_text,
            "raw_text": raw_text,
            "words": words,
            "duration_s": round(dur, 3),
            "avg_logprob": round(avg_logprob, 3) if avg_logprob is not None else None,
            "post_correct_ms": round(pp_ms, 2),
            "corrections": corrections,
        }


engine = MLXEngine()
app = FastAPI(title="JEE Tutor Local Voice Server")


# ---------------- HTTP endpoints ----------------

class TTSRequest(BaseModel):
    text: str
    model: str | None = None
    voice: str | None = None
    rate: float = 1.0


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "ready": True,
        "tts": DEFAULT_TTS_MODEL,
        "stt": DEFAULT_STT_MODEL,
        "voices": public_voices(DEFAULT_TTS_MODEL),
        "models": public_models(),
    }


@app.get("/voices")
def list_voices(model: str | None = Query(default=None)) -> dict[str, Any]:
    mid = resolve_model_id(model)
    return {"model": mid, "voices": public_voices(mid)}


@app.get("/models")
def list_models() -> dict[str, Any]:
    return {"default": DEFAULT_TTS_MODEL, "models": public_models()}


@app.post("/tts")
async def tts_endpoint(req: TTSRequest) -> dict[str, Any]:
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(
        engine.executor,
        engine.synthesize_sync,
        req.text,
        req.model,
        req.voice,
        req.rate,
    )


# ---------------- Streaming STT WebSocket ----------------

def _frame_rms(frame: bytes) -> float:
    arr = np.frombuffer(frame, dtype="<i2").astype(np.float32) / 32768.0
    if arr.size == 0:
        return 0.0
    return float(np.sqrt(np.mean(arr * arr)))


@app.websocket("/stt")
async def stt_ws(ws: WebSocket) -> None:
    await ws.accept()
    loop = asyncio.get_running_loop()
    send_lock = asyncio.Lock()
    closed = False

    # Warm STT in the background right when a live voice session connects
    # (lazy: nothing loads until voice mode is actually opened).
    if engine._stt_model is None:
        loop.run_in_executor(engine.executor, engine.warm_stt_sync)

    vad = webrtcvad.Vad(2)  # balanced aggressiveness (0..3)
    rms_threshold = float(os.environ.get("JEE_VAD_RMS", "0.008"))
    partial_interval_bytes = int(SAMPLE_RATE_STT * 2 * 0.45)  # ~450 ms of new audio
    max_utt_bytes = SAMPLE_RATE_STT * 2 * 30  # 30 s safety cap
    vad_ping_s = 0.10  # re-emit vad:true periodically so backend 300 ms barge-in fires reliably

    pending_bytes = bytearray()
    pre_roll: collections.deque[bytes] = collections.deque(maxlen=10)  # 200 ms pre-roll
    recent_voiced: collections.deque[bool] = collections.deque(maxlen=5)
    utt_buf = bytearray()

    in_speech = False
    first_speech_at: float | None = None
    silence_ms = 0.0
    last_vad_emit = 0.0
    last_partial_text = ""
    last_partial_len = 0
    partial_running = False
    gen_id = 0  # bumped on finalize/reset so stale partials are dropped
    context_terms: list[str] = []
    lang_hint: str | None = None

    async def send_json(payload: dict[str, Any]) -> None:
        nonlocal closed
        if closed:
            return
        async with send_lock:
            try:
                await ws.send_text(json.dumps(payload))
            except Exception:
                closed = True

    def reset_utterance() -> None:
        nonlocal in_speech, first_speech_at, silence_ms, last_partial_text, last_partial_len, gen_id
        in_speech = False
        first_speech_at = None
        silence_ms = 0.0
        last_partial_text = ""
        last_partial_len = 0
        utt_buf.clear()
        recent_voiced.clear()
        gen_id += 1

    async def run_partial(buf_snapshot: bytes, my_gen: int) -> None:
        nonlocal partial_running, last_partial_text
        try:
            # Transcribe at most the last 15 s for responsive partials (skip post-correction for speed)
            window = buf_snapshot[-(SAMPLE_RATE_STT * 2 * 15):]
            ctx_snap = list(context_terms)
            lh_snap = lang_hint
            res = await loop.run_in_executor(
                engine.executor,
                lambda: engine.transcribe_sync(
                    window,
                    word_timestamps=False,
                    context_terms=ctx_snap,
                    lang_hint=lh_snap,
                    post_correct=False,
                ),
            )
            if my_gen != gen_id or closed:
                return
            text = (res.get("text") or "").strip()
            if text and text != last_partial_text:
                last_partial_text = text
                await send_json({"type": "partial", "text": text})
        except Exception as e:
            log.warning("STT partial error: %s", e)
        finally:
            partial_running = False

    async def emit_final(*, reason: str) -> None:
        nonlocal partial_running
        if len(utt_buf) < int(SAMPLE_RATE_STT * 2 * 0.15):
            if in_speech:
                await send_json({"type": "vad", "speaking": False})
            reset_utterance()
            return
        buf_snapshot = bytes(utt_buf)
        fsa = first_speech_at
        # Trim trailing pure silence (keep up to 250 ms tail so final consonant isn't cut)
        keep_tail_ms = 250.0
        if reason == "eot" and silence_ms > keep_tail_ms:
            trim_bytes = int((silence_ms - keep_tail_ms) / 1000.0 * SAMPLE_RATE_STT) * 2
            if trim_bytes > 0 and len(buf_snapshot) - trim_bytes >= int(SAMPLE_RATE_STT * 2 * 0.2):
                buf_snapshot = buf_snapshot[:-trim_bytes]
        reset_utterance()
        await send_json({"type": "vad", "speaking": False})
        ctx_snap = list(context_terms)
        lh_snap = lang_hint
        try:
            res = await loop.run_in_executor(
                engine.executor,
                lambda: engine.transcribe_sync(
                    buf_snapshot,
                    word_timestamps=True,
                    context_terms=ctx_snap,
                    lang_hint=lh_snap,
                    post_correct=True,
                ),
            )
        except Exception as e:
            log.warning("STT final error: %s", e)
            await send_json({"type": "error", "message": f"Transcription failed: {e}"})
            return
        text = (res.get("text") or "").strip()
        if not text:
            return
        log.info("STT final (%s, %.2fs): %r", reason, res.get("duration_s", 0.0), text)
        await send_json({
            "type": "final",
            "text": text,
            "words": res.get("words") or [],
            "first_speech_at": fsa,
            "duration_s": res.get("duration_s", 0.0),
        })

    finalizing = False
    try:
        while not closed:
            msg = await ws.receive()
            if msg.get("type") == "websocket.disconnect":
                break
            raw_text = msg.get("text")
            if raw_text:
                try:
                    data = json.loads(raw_text)
                except json.JSONDecodeError:
                    continue
                if data.get("type") == "finalize":
                    # Push-to-talk release: emit final immediately without waiting for silence/EoT
                    await emit_final(reason="finalize")
                elif data.get("type") == "reset":
                    if in_speech:
                        await send_json({"type": "vad", "speaking": False})
                    reset_utterance()
                elif data.get("type") == "context":
                    terms_in = data.get("terms") or []
                    if isinstance(terms_in, list):
                        context_terms = stt_context.clean_terms(terms_in)
                    lh = data.get("lang_hint")
                    lang_hint = str(lh).strip().lower() if lh else None
                    log.info("STT context updated: %d terms, lang_hint=%s", len(context_terms), lang_hint)
                continue

            raw_bytes = msg.get("bytes")
            if not raw_bytes:
                continue
            pending_bytes.extend(raw_bytes)

            while len(pending_bytes) >= FRAME_BYTES:
                frame = bytes(pending_bytes[:FRAME_BYTES])
                del pending_bytes[:FRAME_BYTES]

                rms = _frame_rms(frame)
                try:
                    is_voiced = rms >= rms_threshold and vad.is_speech(frame, SAMPLE_RATE_STT)
                except Exception:
                    is_voiced = rms >= rms_threshold

                if not in_speech:
                    pre_roll.append(frame)
                    recent_voiced.append(is_voiced)
                    if sum(recent_voiced) >= 3:
                        in_speech = True
                        first_speech_at = time.monotonic() - (len(pre_roll) * FRAME_MS / 1000.0)
                        silence_ms = 0.0
                        last_partial_text = ""
                        last_partial_len = 0
                        utt_buf.extend(b"".join(pre_roll))
                        pre_roll.clear()
                        last_vad_emit = time.monotonic()
                        await send_json({"type": "vad", "speaking": True})
                    continue

                # Currently inside an utterance
                utt_buf.extend(frame)
                now = time.monotonic()
                if is_voiced:
                    silence_ms = 0.0
                    if now - last_vad_emit >= vad_ping_s:
                        last_vad_emit = now
                        await send_json({"type": "vad", "speaking": True})
                else:
                    silence_ms += FRAME_MS
                    if silence_ms == 260.0:
                        await send_json({"type": "vad", "speaking": False})

                # Periodic streaming partial while speaking
                if (
                    not partial_running
                    and not finalizing
                    and silence_ms < 700.0
                    and len(utt_buf) >= int(SAMPLE_RATE_STT * 2 * 0.45)
                    and len(utt_buf) - last_partial_len >= partial_interval_bytes
                ):
                    partial_running = True
                    last_partial_len = len(utt_buf)
                    asyncio.create_task(run_partial(bytes(utt_buf), gen_id))

                # Semantic end-of-turn check (~700 ms floor, 2000 ms cap)
                should_finalize = False
                if len(utt_buf) >= max_utt_bytes:
                    should_finalize = True
                    reason = "max_len"
                elif silence_ms >= eot.MAX_WAIT_MS:
                    should_finalize = True
                    reason = "eot_max"
                elif silence_ms >= eot.MIN_SILENCE_MS:
                    # Make sure we have a fresh partial before deciding clause completeness
                    if not last_partial_text or len(utt_buf) - last_partial_len >= int(SAMPLE_RATE_STT * 2 * 0.25):
                        if not partial_running:
                            partial_running = True
                            last_partial_len = len(utt_buf)
                            await run_partial(bytes(utt_buf), gen_id)
                    if eot.is_turn_complete(last_partial_text, silence_ms):
                        should_finalize = True
                        reason = "eot"

                if should_finalize:
                    finalizing = True
                    try:
                        await emit_final(reason=reason)
                    finally:
                        finalizing = False
                    break
    except WebSocketDisconnect:
        pass
    except Exception as e:
        log.warning("STT websocket error: %s", e)
        await send_json({"type": "error", "message": str(e)})
    finally:
        closed = True


def main() -> None:
    parser = argparse.ArgumentParser(description="JEE Tutor local MLX voice server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8796)
    args = parser.parse_args()
    log.info("Starting voice server on %s:%d (TTS=%s, STT=%s)", args.host, args.port, DEFAULT_TTS_MODEL, DEFAULT_STT_MODEL)
    uvicorn.run(app, host=args.host, port=args.port, log_level="info")


if __name__ == "__main__":
    main()
