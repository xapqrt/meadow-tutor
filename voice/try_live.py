"""Live end-to-end check against `/api/voice/live?doc=<id>`.

Streams a 16 kHz mono PCM16 WAV file in real-time frames (40 ms chunks) followed by
silence so semantic end-of-turn fires, then prints received events and latency from
end of speech to first teacher audio (`say` clip, and separately `backchannel`).

Usage:
  say -o /tmp/q.aiff "what is the equilibrium constant"
  afconvert -f WAVE -d LEI16@16000 /tmp/q.aiff /tmp/q.wav
  voice/.venv/bin/python voice/try_live.py /tmp/q.wav --url ws://127.0.0.1:8795/api/voice/live?doc=3
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import json
import sys
import time
import wave
from pathlib import Path

import websockets


async def run(
    wav_path: Path,
    url: str,
    voice: str | None,
    tts: str | None,
    rate: float,
    timeout: float,
    save_wav: Path | None = None,
    interrupt_after_first_say: bool = False,
    mute_to_finalize: bool = False,
) -> int:
    with wave.open(str(wav_path), "rb") as wf:
        assert wf.getnchannels() == 1, f"expected mono WAV, got {wf.getnchannels()} channels"
        assert wf.getsampwidth() == 2, f"expected PCM16 WAV, got {wf.getsampwidth()} bytes/sample"
        assert wf.getframerate() == 16000, f"expected 16000 Hz WAV, got {wf.getframerate()}"
        pcm = wf.readframes(wf.getnframes())
        speech_s = wf.getnframes() / 16000.0

    frame_bytes = 640 * 2  # 40 ms @ 16 kHz PCM16 mono
    print(f"Loaded {wav_path} ({speech_s:.2f}s, {len(pcm)} bytes)")

    async with websockets.connect(url, max_size=None) as ws:
        hello = {"type": "hello", "voice": voice, "tts": tts, "rate": rate}
        await ws.send(json.dumps(hello))

        # Wait for ready + listening
        t_conn = time.monotonic()
        while True:
            ev = json.loads(await asyncio.wait_for(ws.recv(), timeout=180))
            print(f"[{time.monotonic() - t_conn:5.2f}s] <- {ev.get('type')}: {str(ev)[:160]}")
            if ev.get("type") == "error":
                return 1
            if ev.get("type") == "state" and ev.get("state") == "listening":
                break

        stop_recv = asyncio.Event()
        audio_chunks: list[bytes] = []
        audio_sr = 24000
        stats = {
            "t_speech_end": None,
            "t_final": None,
            "t_backchannel": None,
            "t_first_text": None,
            "t_first_say": None,
            "partials": 0,
            "says": 0,
            "cues": 0,
            "voices": set(),
            "stopped": False,
            "text": "",
        }

        async def recv_loop():
            nonlocal audio_sr
            try:
                while not stop_recv.is_set():
                    raw = await asyncio.wait_for(ws.recv(), timeout=timeout)
                    now = time.monotonic()
                    ev = json.loads(raw)
                    et = ev.get("type")
                    rel = (now - stats["t_speech_end"]) if stats["t_speech_end"] else 0.0
                    if et == "partial":
                        stats["partials"] += 1
                        print(f"[+{rel:5.2f}s] partial: {ev.get('text')}")
                    elif et == "final":
                        stats["t_final"] = now
                        print(f"[+{rel:5.2f}s] FINAL: {ev.get('text')!r} signals={ev.get('signals')}")
                    elif et == "backchannel":
                        if stats["t_backchannel"] is None:
                            stats["t_backchannel"] = now
                        print(f"[+{rel:5.2f}s] backchannel: {len(ev.get('audio', ''))} b64 chars @ {ev.get('sampleRate')} Hz voice={ev.get('voice')}")
                    elif et == "teacher_text":
                        if stats["t_first_text"] is None:
                            stats["t_first_text"] = now
                        stats["text"] += ev.get("delta", "")
                    elif et == "cue":
                        stats["cues"] += 1
                        print(f"[+{rel:5.2f}s] cue: {ev.get('kind')}:{ev.get('arg')}")
                    elif et == "say":
                        stats["says"] += 1
                        if ev.get("voice"):
                            stats["voices"].add(ev["voice"])
                        if stats["t_first_say"] is None:
                            stats["t_first_say"] = now
                        if ev.get("audio"):
                            audio_sr = int(ev.get("sampleRate") or 24000)
                            audio_chunks.append(base64.b64decode(ev["audio"]))
                        print(f"[+{rel:5.2f}s] say#{ev.get('id')} (voice={ev.get('voice')}): {ev.get('text')!r} ({len(ev.get('words', []))} words, {ev.get('sampleRate')} Hz)")
                        if interrupt_after_first_say and stats["says"] == 1:
                            print(f"[+{rel:5.2f}s] -> sending interrupt mid-speech!")
                            await ws.send(json.dumps({"type": "interrupt"}))
                    elif et == "stopped":
                        stats["stopped"] = True
                        print(f"[+{rel:5.2f}s] stopped")
                        if interrupt_after_first_say:
                            stop_recv.set()
                            return
                    elif et == "state":
                        print(f"[+{rel:5.2f}s] state: {ev.get('state')}")
                    elif et == "turn_end":
                        print(f"[+{rel:5.2f}s] turn_end")
                        stop_recv.set()
                        return
                    elif et == "error":
                        print(f"[+{rel:5.2f}s] ERROR: {ev.get('message')}")
                        stop_recv.set()
                        return
            except asyncio.TimeoutError:
                print("Timed out waiting for turn_end")
                stop_recv.set()

        reader = asyncio.create_task(recv_loop())

        # Stream real speech frames
        for i in range(0, len(pcm), frame_bytes):
            await ws.send(pcm[i:i + frame_bytes])
            await asyncio.sleep(0.04)
        stats["t_speech_end"] = time.monotonic()

        if mute_to_finalize:
            print("-> finished streaming WAV speech, sending mute:true for immediate finalize...")
            await ws.send(json.dumps({"type": "mute", "on": True}))
        else:
            print("-> finished streaming WAV speech, sending trailing silence for EoT...")
            silence_frame = b"\x00" * frame_bytes
            for _ in range(int(2.6 / 0.04)):
                if stop_recv.is_set():
                    break
                await ws.send(silence_frame)
                await asyncio.sleep(0.04)

        await reader

        if save_wav and audio_chunks:
            save_wav.parent.mkdir(parents=True, exist_ok=True)
            with wave.open(str(save_wav), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(audio_sr)
                wf.writeframes(b"".join(audio_chunks))
            dur = sum(len(c) for c in audio_chunks) / 2 / audio_sr
            print(f"Saved teacher audio to {save_wav} ({dur:.2f}s @ {audio_sr} Hz)")

        print("\n=== SUMMARY ===")
        print(f"partials: {stats['partials']}, says: {stats['says']}, cues: {stats['cues']}, voices: {sorted(stats['voices'])}, stopped: {stats['stopped']}")
        print(f"teacher_text len: {len(stats['text'])}")
        print(f"teacher_text preview: {stats['text'][:240]!r}")
        if stats["t_speech_end"]:
            t0 = stats["t_speech_end"]
            for k, label in [
                ("t_final", "end_of_speech -> final"),
                ("t_backchannel", "end_of_speech -> backchannel"),
                ("t_first_text", "end_of_speech -> first teacher_text"),
                ("t_first_say", "end_of_speech -> first say audio"),
            ]:
                if stats[k] is not None:
                    print(f"{label}: {(stats[k] - t0) * 1000:.0f} ms")
        if interrupt_after_first_say:
            return 0 if stats["stopped"] and stats["says"] >= 1 else 2
        return 0 if stats["says"] > 0 and stats["t_final"] is not None else 2


def main():
    p = argparse.ArgumentParser()
    p.add_argument("wav", type=Path)
    p.add_argument("--url", default="ws://127.0.0.1:8795/api/voice/live?doc=35")
    p.add_argument("--voice", default=None)
    p.add_argument("--tts", default=None)
    p.add_argument("--rate", type=float, default=1.0)
    p.add_argument("--timeout", type=float, default=90.0)
    p.add_argument("--save-wav", type=Path, default=None)
    p.add_argument("--interrupt-after-say", action="store_true")
    p.add_argument("--mute-to-finalize", action="store_true")
    args = p.parse_args()
    raise SystemExit(asyncio.run(run(
        args.wav, args.url, args.voice, args.tts, args.rate, args.timeout,
        save_wav=args.save_wav,
        interrupt_after_first_say=args.interrupt_after_say,
        mute_to_finalize=args.mute_to_finalize,
    )))


if __name__ == "__main__":
    main()
