"""Mac-native Voice Director backend: parses synchronized stage cues and synthesizes local speech.

Priority on Apple Silicon Mac:
1. Local Apple Silicon neural TTS (`mlx-audio` / Kokoro-82M) if installed -> cached WAV in data/voice/
2. Local macOS `say` + `afconvert` (instant, zero API cost, supports rate scaling) -> cached M4A/AIFF in data/voice/
3. Graceful cue-plan JSON fallback so the browser's Web Speech API speaks with zero latency anywhere.
"""
from __future__ import annotations

import asyncio
import hashlib
import importlib.util
import re
import shutil
import sys
from pathlib import Path

from . import library

VOICE_DIR = library.DATA / "voice"
MAX_CACHED_CLIPS = 150
CUE_RE = re.compile(r"\[(focus|animate|pause|step|highlight):([^\]]+)\]")
KOKORO_MODEL = "mlx-community/Kokoro-82M-bf16"


def detect_engine() -> str:
    """Detect the highest-quality local Mac voice engine available."""
    if sys.platform != "darwin":
        return "web_speech"
    if shutil.which("mlx_audio.tts.generate") or importlib.util.find_spec("mlx_audio") is not None:
        return "mlx_kokoro"
    if shutil.which("say"):
        return "macos_say"
    return "web_speech"


def voice_status() -> dict:
    engine = detect_engine()
    return {
        "engine": engine,
        "neural": engine == "mlx_kokoro",
        "platform": sys.platform,
    }


def parse_director_script(text: str) -> list[dict]:
    """Split a Director Script into ordered spoken segments with attached stage cues."""
    # Strip code fences and meta blocks so voice only speaks the punchy narration
    clean = re.sub(r"```[\s\S]*?```", " ", text).strip()
    if not clean:
        return []
    segments: list[dict] = []
    pos = 0
    pending_cues: list[dict] = []

    for m in CUE_RE.finditer(clean):
        before = clean[pos:m.start()].strip()
        if before:
            segments.append({"text": before, "cues": pending_cues})
            pending_cues = []
        pending_cues.append({"kind": m.group(1), "arg": m.group(2).strip()})
        pos = m.end()

    tail = clean[pos:].strip()
    if tail or pending_cues:
        segments.append({"text": tail, "cues": pending_cues})
    return segments


def _prune_cache() -> None:
    """Keep data/voice/ bounded to MAX_CACHED_CLIPS newest audio files."""
    if not VOICE_DIR.exists():
        return
    files = sorted(
        (p for p in VOICE_DIR.iterdir() if p.is_file() and p.suffix in {".wav", ".m4a", ".aiff"}),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    for stale in files[MAX_CACHED_CLIPS:]:
        stale.unlink(missing_ok=True)


async def _synthesize_mlx_kokoro(cleaned: str, rate: float, key: str) -> Path | None:
    """Run local Apple Silicon MLX Kokoro-82M neural TTS if installed."""
    out_wav = VOICE_DIR / f"mlx_{key}.wav"
    if out_wav.exists():
        return out_wav
    prefix = VOICE_DIR / f"mlx_{key}"
    speed = max(0.75, min(2.0, rate))
    cmd = (
        ["mlx_audio.tts.generate"]
        if shutil.which("mlx_audio.tts.generate")
        else [sys.executable, "-m", "mlx_audio.tts.generate"]
    )
    cmd += [
        "--model", KOKORO_MODEL,
        "--text", cleaned,
        "--speed", f"{speed:.2f}",
        "--file_prefix", str(prefix),
        "--join_audio",
    ]
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
        await asyncio.wait_for(proc.communicate(), 25)
    except Exception:
        return None
    if out_wav.exists():
        _prune_cache()
        return out_wav
    # Some mlx_audio versions write `<prefix>_000.wav`
    alt = VOICE_DIR / f"mlx_{key}_000.wav"
    if alt.exists():
        alt.rename(out_wav)
        _prune_cache()
        return out_wav
    return None


async def synthesize_mac(text: str, rate: float = 1.25, voice: str = "Samantha") -> Path | None:
    """Synthesize spoken audio locally on macOS (MLX Kokoro -> macOS `say` -> None). Cached by content hash."""
    cleaned = re.sub(r"\[[^\]]+\]", "", text).strip()
    if not cleaned or sys.platform != "darwin":
        return None
    VOICE_DIR.mkdir(parents=True, exist_ok=True)
    speed = max(0.75, min(2.0, rate))
    wpm = max(140, min(360, int(195 * speed)))
    key = hashlib.sha256(f"{voice}:{wpm}:{cleaned}".encode()).hexdigest()[:16]

    engine = detect_engine()
    if engine == "mlx_kokoro":
        neural = await _synthesize_mlx_kokoro(cleaned, speed, key)
        if neural:
            return neural

    if not shutil.which("say"):
        return None
    out = VOICE_DIR / f"{key}.m4a"
    if out.exists():
        return out
    aiff = VOICE_DIR / f"{key}.aiff"
    proc = await asyncio.create_subprocess_exec(
        "say", "-v", voice, "-r", str(wpm), "-o", str(aiff), cleaned,
        stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL,
    )
    await asyncio.wait_for(proc.communicate(), 20)
    if proc.returncode != 0 or not aiff.exists():
        return None
    if shutil.which("afconvert"):
        conv = await asyncio.create_subprocess_exec(
            "afconvert", "-f", "m4af", "-d", "aac", str(aiff), str(out),
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL,
        )
        await asyncio.wait_for(conv.communicate(), 20)
        aiff.unlink(missing_ok=True)
        if conv.returncode == 0 and out.exists():
            _prune_cache()
            return out
    if aiff.exists():
        _prune_cache()
        return aiff
    return None
