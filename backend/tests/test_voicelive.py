"""Tests for the live voice tutor: spoken(), StreamingSentenceSplitter, cues, signals, EoT, and WebSocket flow."""
from __future__ import annotations

import asyncio
import base64
import json
import threading
import time

import pytest
import websockets
from conftest import BINOMIAL
from fastapi import FastAPI, WebSocket
from fastapi.testclient import TestClient

from app import teacher, voicelive


# ---------------- spoken() & sentence splitter ----------------

def test_spoken_skips_fences_display_math_citations_and_formats_kc():
    raw = (
        "> **Key idea:** At equilibrium [[35:2]], the constant is $K_c$ ([[35:4]]).\n\n"
        "$$K_c = \\frac{[C]^c}{[A]^a}$$\n\n"
        "```ui\nreturn <Plot fn={x => x*x} />\n```\n\n"
        "Check ==this== **bold** *result* with `x = 1`.\n\n"
        "```meta\n{\"move\":\"explain\"}\n```"
    )
    out = voicelive.spoken(raw)
    assert "Plot" not in out
    assert "meta" not in out
    assert "[[35:2]]" not in out
    assert "[[35:4]]" not in out
    assert "$$" not in out
    assert "==" not in out and "**" not in out
    assert "K c" in out
    assert "Key idea:" in out
    assert "result" in out


def test_streaming_splitter_skips_split_fences_and_extracts_cues_in_order():
    chunks = [
        "Great, [focus:slider_T] watch ",
        "what happens to $K_",
        "c$ now. Dr. Smith noted 0.24 ",
        "moles [[35:2]] stays tiny.\n\n`",
        "``ui\n<Stage>secret code. Not spoken!</Stage>\n``",
        "`\n\n[animate:T 300->500] Notice ",
        "it shifts right! [open:radar]",
    ]
    sp = voicelive.StreamingSentenceSplitter()
    emitted: list[dict] = []
    for c in chunks:
        emitted.extend(sp.feed(c))
    emitted.extend(sp.flush())

    texts = [e["text"] for e in emitted if e["text"]]
    assert texts == [
        "Great,",
        "watch what happens to K c now.",
        "Dr. Smith noted 0.24 moles stays tiny.",
        "Notice it shifts right!",
    ]
    assert emitted[0]["cues"] == []
    assert emitted[1]["cues"] == [{"kind": "focus", "arg": "slider_T"}]
    assert emitted[2]["cues"] == []
    assert emitted[3]["cues"] == [{"kind": "animate", "arg": "T 300->500"}]
    # Trailing standalone cue emitted on flush before turn_end
    assert emitted[-1] == {"text": "", "cues": [{"kind": "open", "arg": "radar"}]}
    for e in emitted:
        assert "secret code" not in e["text"]
        assert "35:2" not in e["text"]


def test_streaming_splitter_handles_unclosed_math_and_citations_across_chunks():
    sp = voicelive.StreamingSentenceSplitter()
    out = []
    for ch in "So $K_c$ means products over reactants [[3:1]]. Next one!":
        out.extend(sp.feed(ch))
    out.extend(sp.flush())
    assert [e["text"] for e in out] == [
        "So K c means products over reactants.",
        "Next one!",
    ]


# ---------------- signals & end-of-turn ----------------

def test_compute_signals_counts_fillers_restarts_pause_and_wpm():
    words = [
        {"w": "Um,", "start": 0.0, "end": 0.4},
        {"w": "I", "start": 0.4, "end": 0.6},
        {"w": "I", "start": 0.7, "end": 0.9},
        {"w": "think", "start": 0.9, "end": 1.2},
        {"w": "like", "start": 1.2, "end": 1.5},
        {"w": "eq-", "start": 1.5, "end": 1.8},
        {"w": "equilibrium", "start": 1.9, "end": 2.6},
        {"w": "hmm", "start": 2.6, "end": 3.0},
    ]
    sig = voicelive.compute_signals(words, teacher_stopped_at=10.0, first_speech_at=12.1)
    assert sig["pause_before_s"] == 2.1
    assert sig["fillers"] == 3  # um, like, hmm
    assert sig["restarts"] == 2  # I I, eq- equilibrium
    assert sig["duration_s"] == 3.0
    assert sig["words_per_min"] == 160

    prefix = voicelive.format_signals_prefix(sig)
    assert "paused 2.1 s before answering" in prefix
    assert "3 fillers" in prefix
    assert "2 restarts" in prefix
    assert "sounded unsure" in prefix


def test_end_of_turn_heuristic():
    # Empty or too short silence
    assert not voicelive.is_turn_complete("", 1500)
    assert not voicelive.is_turn_complete("What is Kc?", 400)
    # Complete question / clause after ~700 ms
    assert voicelive.is_turn_complete("What is the equilibrium constant?", 750)
    assert voicelive.is_turn_complete("I think it increases with temperature", 750)
    assert voicelive.is_turn_complete("yes", 750)
    # Dangling word / trailing comma keeps listening past 700 ms
    assert not voicelive.is_turn_complete("Because the concentration is", 900)
    assert not voicelive.is_turn_complete("Wait, um", 1100)
    assert not voicelive.is_turn_complete("So first I divide,", 1000)
    # Max wait (~2 s) forces completion
    assert voicelive.is_turn_complete("Because the concentration is", 2000)


# ---------------- teacher voice_mode flag ----------------

def test_teacher_voice_mode_flag(fake_llm):
    fake_llm.reply = "Sure thing!\n\n```meta\n{\"move\":\"chat\"}\n```"

    async def run(vm: bool):
        return [e async for e in teacher.turn(BINOMIAL, "hi there", stage_mode=True, voice_mode=vm)]

    asyncio.run(run(False))
    p_off = fake_llm.prompts[-1]
    assert "VOICE MODE IS ACTIVE" not in p_off

    asyncio.run(run(True))
    p_on = fake_llm.prompts[-1]
    assert "VOICE MODE IS ACTIVE" in p_on
    assert "60 words" in p_on


# ---------------- WebSocket flow ----------------

class FakeVoiceManager(voicelive.VoiceManager):
    def __init__(self):
        super().__init__()
        self.synth_calls: list[dict] = []
        self.delay_s = 0.0

    async def ensure_started(self) -> dict:
        return {
            "ready": True,
            "tts": "fake-tts",
            "voices": [{"id": "af_heart", "label": "Heart (US Female)"}, {"id": "am_michael", "label": "Michael (US Male)"}],
            "models": [{"id": "fake-tts", "label": "Fake TTS"}],
        }

    async def synthesize(self, text: str, *, model: str | None = None, voice: str | None = None, rate: float = 1.0) -> dict:
        self.synth_calls.append({"text": text, "model": model, "voice": voice, "rate": rate})
        if self.delay_s:
            await asyncio.sleep(self.delay_s)
        pcm = base64.b64encode(b"\x00\x00" * 2400).decode()  # 0.1 s at 24 kHz
        return {"audio": pcm, "sampleRate": 24000, "duration_s": 0.6}


class _FakeSTTServer:
    """Tiny local WebSocket server that relays injected STT events to the backend."""

    def __init__(self):
        self.loop = asyncio.new_event_loop()
        self.port = 0
        self.ready = threading.Event()
        self.connected = threading.Event()
        self._ws = None
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()
        self.ready.wait(timeout=5)

    def _run(self):
        asyncio.set_event_loop(self.loop)
        self.loop.run_until_complete(self._serve())

    async def _serve(self):
        self.received: list[str] = []
        async def handler(ws):
            self._ws = ws
            self.connected.set()
            async for msg in ws:
                if isinstance(msg, str):
                    self.received.append(msg)

        async with websockets.serve(handler, "127.0.0.1", 0) as srv:
            self.port = srv.sockets[0].getsockname()[1]
            self.ready.set()
            self._stop = self.loop.create_future()
            await self._stop

    def send_event(self, ev: dict):
        assert self._ws is not None
        fut = asyncio.run_coroutine_threadsafe(self._ws.send(json.dumps(ev)), self.loop)
        fut.result(timeout=5)

    def close(self):
        if hasattr(self, "_stop") and not self._stop.done():
            self.loop.call_soon_threadsafe(self._stop.set_result, None)
        self._thread.join(timeout=3)


def _make_test_app(vm: FakeVoiceManager, stt_url: str) -> FastAPI:
    app = FastAPI()

    @app.websocket("/api/voice/live")
    async def live(ws: WebSocket, doc: int = BINOMIAL):
        await voicelive.handle_voice_live(ws, doc, voice_mgr=vm, stt_ws_url=stt_url)

    return app


def test_websocket_full_flow_with_fake_stt_tts(fake_llm):
    fake_llm.reply = (
        "[focus:kc] Here's the idea for $K_c$ [[35:2]]. "
        "It stays constant at a fixed temperature!\n\n"
        "```ui\n<Stage />\n```\n\n"
        "```meta\n{\"move\":\"explain\"}\n```"
    )
    vm = FakeVoiceManager()
    stt = _FakeSTTServer()
    try:
        app = _make_test_app(vm, f"ws://127.0.0.1:{stt.port}")
        client = TestClient(app)
        with client.websocket_connect(f"/api/voice/live?doc={BINOMIAL}") as ws:
            ws.send_text(json.dumps({"type": "hello", "voice": "af_heart", "tts": "fake-tts", "rate": 1.1}))
            # Loading -> Ready -> Listening
            first_events = [json.loads(ws.receive_text()) for _ in range(3)]
            assert first_events[0] == {"type": "state", "state": "loading"}
            assert first_events[1]["type"] == "ready"
            assert first_events[1]["tts"] == "fake-tts"
            assert len(first_events[1]["voices"]) == 2
            assert first_events[2] == {"type": "state", "state": "listening"}

            assert stt.connected.wait(timeout=3)
            stt.send_event({"type": "partial", "text": "what is"})
            ev_p = json.loads(ws.receive_text())
            assert ev_p == {"type": "partial", "text": "what is"}

            stt.send_event({
                "type": "final",
                "text": "um what is K c?",
                "words": [
                    {"w": "um", "start": 0.0, "end": 0.3},
                    {"w": "what", "start": 0.3, "end": 0.6},
                    {"w": "is", "start": 0.6, "end": 0.8},
                    {"w": "K", "start": 0.8, "end": 1.0},
                    {"w": "c?", "start": 1.0, "end": 1.3},
                ],
                "duration_s": 1.3,
            })

            seen = []
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                ev = json.loads(ws.receive_text())
                seen.append(ev)
                if ev["type"] == "turn_end":
                    break

            types = [e["type"] for e in seen]
            assert "final" in types
            final_ev = next(e for e in seen if e["type"] == "final")
            assert final_ev["signals"]["fillers"] == 1
            assert "backchannel" in types
            assert "teacher_text" in types
            assert "cue" in types
            assert "say" in types
            assert "turn_end" in types

            # Cue precedes the first say clip
            cue_idx = types.index("cue")
            say_idx = types.index("say")
            assert cue_idx < say_idx
            assert seen[cue_idx] == {"type": "cue", "kind": "focus", "arg": "kc"}

            says = [e for e in seen if e["type"] == "say"]
            assert "K c" in says[0]["text"]
            assert "35:2" not in says[0]["text"]
            assert says[0]["words"] and "w" in says[0]["words"][0]
            assert "Stage" not in "".join(s["text"] for s in says)

            # Prompt received signals prefix and voice_mode instructions
            assert "1 filler" in fake_llm.prompts[-1]
            assert "VOICE MODE IS ACTIVE" in fake_llm.prompts[-1]
    finally:
        stt.close()


def test_websocket_interrupt_stops_speech(fake_llm):
    fake_llm.reply = (
        "Sentence one is quite clear. "
        "Sentence two should not be sent after interrupt. "
        "Sentence three also must not be sent.\n\n"
        "```meta\n{\"move\":\"explain\"}\n```"
    )
    vm = FakeVoiceManager()
    vm.delay_s = 0.25
    stt = _FakeSTTServer()
    try:
        app = _make_test_app(vm, f"ws://127.0.0.1:{stt.port}")
        client = TestClient(app)
        with client.websocket_connect(f"/api/voice/live?doc={BINOMIAL}") as ws:
            ws.send_text(json.dumps({"type": "hello", "voice": "af_heart", "tts": "fake-tts", "rate": 1.0}))
            for _ in range(3):
                ws.receive_text()
            assert stt.connected.wait(timeout=3)
            ws.send_text(json.dumps({"type": "text", "text": "explain equilibrium"}))
            # Wait until speaking begins, then interrupt immediately
            while True:
                ev = json.loads(ws.receive_text())
                if ev["type"] == "state" and ev["state"] == "speaking":
                    break
            ws.send_text(json.dumps({"type": "interrupt"}))
            seen = []
            deadline = time.monotonic() + 3
            while time.monotonic() < deadline:
                ev = json.loads(ws.receive_text())
                seen.append(ev)
                if ev["type"] == "stopped":
                    break
            assert any(e["type"] == "stopped" for e in seen)
            assert not any(e["type"] == "say" for e in seen)
    finally:
        stt.close()


def test_missing_venv_reports_setup_command(monkeypatch, tmp_path):
    monkeypatch.setattr(voicelive, "VOICE_PYTHON", tmp_path / "nonexistent" / "python")
    monkeypatch.delenv("JEE_VOICE_URL", raising=False)
    vm = voicelive.VoiceManager()

    with pytest.raises(voicelive.VoiceProcessError, match=r"\./voice/setup\.sh"):
        asyncio.run(vm.ensure_started())


def test_hinglish_detection_and_english_replies(fake_llm):
    assert voicelive.is_hinglish("yaar ye Kc wala formula samajh nahi aaya")
    assert voicelive.is_hinglish("यार ये क्या है")
    assert not voicelive.is_hinglish("what is the equilibrium constant")
    assert not voicelive.is_hinglish("explain Le Chatelier principle")

    fake_llm.reply = "Bilkul! Dekho screen par.\n\n```meta\n{\"move\":\"explain\"}\n```"
    async def run():
        return [e async for e in teacher.turn(BINOMIAL, "yaar samajh nahi aaya", stage_mode=True, voice_mode=True)]
    asyncio.run(run())
    assert "Hinglish" in fake_llm.prompts[-1]
    assert "always reply in clear, simple english" in fake_llm.prompts[-1].lower()


def test_push_to_talk_mute_triggers_immediate_finalize(fake_llm):
    vm = FakeVoiceManager()
    stt = _FakeSTTServer()
    try:
        app = _make_test_app(vm, f"ws://127.0.0.1:{stt.port}")
        client = TestClient(app)
        with client.websocket_connect(f"/api/voice/live?doc={BINOMIAL}") as ws:
            ws.send_text(json.dumps({"type": "hello", "voice": None, "tts": "fake-tts", "rate": 1.0}))
            for _ in range(3):
                ws.receive_text()
            assert stt.connected.wait(timeout=3)
            ws.send_text(json.dumps({"type": "mute", "on": True}))
            deadline = time.monotonic() + 2
            while time.monotonic() < deadline and not any(json.loads(m).get("type") == "finalize" for m in stt.received):
                time.sleep(0.02)
            assert any(json.loads(m) == {"type": "finalize"} for m in stt.received)
    finally:
        stt.close()


class HinglishFakeVoiceManager(FakeVoiceManager):
    async def ensure_started(self) -> dict:
        return {
            "ready": True,
            "tts": "fake-tts",
            "voices": [
                {"id": "af_heart", "label": "Heart (US Female)", "lang": "en-us"},
                {"id": "hf_beta", "label": "Hinglish (Female)", "lang": "hi"},
            ],
            "models": [{"id": "fake-tts", "label": "Fake TTS"}],
        }


def test_hinglish_transcript_keeps_selected_english_voice(fake_llm):
    fake_llm.reply = "Sure! Here is how Q and K relate.\n\n```meta\n{\"move\":\"explain\"}\n```"
    vm = HinglishFakeVoiceManager()
    stt = _FakeSTTServer()
    try:
        app = _make_test_app(vm, f"ws://127.0.0.1:{stt.port}")
        client = TestClient(app)
        with client.websocket_connect(f"/api/voice/live?doc={BINOMIAL}") as ws:
            ws.send_text(json.dumps({"type": "hello", "voice": None, "tts": "fake-tts", "rate": 1.0}))
            for _ in range(3):
                ws.receive_text()
            assert stt.connected.wait(timeout=3)
            stt.send_event({
                "type": "final",
                "text": "yaar ye Kc wala formula samajh nahi aaya",
                "duration_s": 2.4,
            })
            seen = []
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                ev = json.loads(ws.receive_text())
                seen.append(ev)
                if ev["type"] == "turn_end":
                    break
            says = [e for e in seen if e["type"] == "say"]
            assert says
            # Voice must stay on default English voice (af_heart) and never auto-switch
            assert says[0]["voice"] == "af_heart"
    finally:
        stt.close()


def test_punctuation_only_chunk_after_inline_cue_is_not_synthesized(fake_llm):
    fake_llm.reply = (
        "Watch it run [animate:b 0.5->2.0]. Then stop.\n\n"
        "```meta\n{\"move\":\"explain\"}\n```"
    )
    vm = FakeVoiceManager()
    stt = _FakeSTTServer()
    try:
        app = _make_test_app(vm, f"ws://127.0.0.1:{stt.port}")
        client = TestClient(app)
        with client.websocket_connect(f"/api/voice/live?doc={BINOMIAL}") as ws:
            ws.send_text(json.dumps({"type": "hello", "voice": "af_heart", "tts": "fake-tts", "rate": 1.0}))
            for _ in range(3):
                ws.receive_text()
            assert stt.connected.wait(timeout=3)
            ws.send_text(json.dumps({"type": "text", "text": "show me"}))
            seen = []
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                ev = json.loads(ws.receive_text())
                seen.append(ev)
                if ev["type"] == "turn_end":
                    break
            say_texts = [e["text"] for e in seen if e["type"] == "say"]
            assert "." not in say_texts
            assert any(e["type"] == "cue" and e["kind"] == "animate" for e in seen)
    finally:
        stt.close()


def test_extract_chapter_terms_reads_concepts_and_formulas(tmp_path):
    import sqlite3
    db_file = tmp_path / "chap.db"
    con = sqlite3.connect(db_file)
    con.execute("CREATE TABLE concepts(id INTEGER PRIMARY KEY, doc_id INTEGER, idx INTEGER, name TEXT)")
    con.execute("CREATE TABLE pages(doc_id INTEGER, n INTEGER, text TEXT, clean TEXT)")
    con.executemany(
        "INSERT INTO concepts(doc_id, idx, name) VALUES(?,?,?)",
        [
            (99, 1, "Le Chatelier's Principle: T, P, and Catalyst"),
            (99, 2, "Relation Between Kp, Kc, and Kx"),
            (99, 3, "Van't Hoff Equation"),
        ],
    )
    con.execute(
        "INSERT INTO pages(doc_id, n, text, clean) VALUES(99, 1, ?, NULL)",
        (r"Haber Process: $\text{N}_2 + 3\text{H}_2 \rightleftharpoons 2\text{NH}_3$. Also $K_c$, $K_p$, $\Delta n_g$.",),
    )
    con.commit()
    con.close()

    terms = voicelive.extract_chapter_terms(99, db_path=db_file)
    low = {t.lower() for t in terms}
    assert "kc" in low
    assert "kp" in low
    assert "nh3" in low
    assert "le chatelier's principle" in low
    assert "van't hoff equation" in low


def test_stt_socket_receives_context_on_connect_and_doc_change(fake_llm):
    vm = FakeVoiceManager()
    stt = _FakeSTTServer()
    try:
        app = _make_test_app(vm, f"ws://127.0.0.1:{stt.port}")
        client = TestClient(app)
        with client.websocket_connect(f"/api/voice/live?doc={BINOMIAL}") as ws:
            ws.send_text(json.dumps({"type": "hello", "voice": "af_heart", "tts": "fake-tts", "rate": 1.0}))
            for _ in range(3):
                ws.receive_text()
            assert stt.connected.wait(timeout=3)
            deadline = time.monotonic() + 3
            while time.monotonic() < deadline and not stt.received:
                time.sleep(0.05)
            assert stt.received
            ctx1 = json.loads(stt.received[0])
            assert ctx1["type"] == "context"
            assert isinstance(ctx1["terms"], list)

            # Switching doc via settings re-sends context
            ws.send_text(json.dumps({"type": "settings", "doc": BINOMIAL + 1, "lang_hint": "hi"}))
            deadline = time.monotonic() + 3
            while time.monotonic() < deadline and len(stt.received) < 2:
                time.sleep(0.05)
            assert len(stt.received) >= 2
            ctx2 = json.loads(stt.received[1])
            assert ctx2["type"] == "context"
            assert ctx2["lang_hint"] == "hi"
    finally:
        stt.close()
