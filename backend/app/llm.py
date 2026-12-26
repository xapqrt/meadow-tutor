"""Gemini through the user's Google subscription, via the Antigravity CLI (`agy`) — the same route T3 Code uses.

No API key and no token handling here: `agy` is already signed in on this Mac. We run it headless in an empty
work directory so it has nothing to read or edit, and ask for structured JSON when we need lesson blocks.
"""
from __future__ import annotations

import asyncio
import hashlib
from collections import deque
import json
import shutil
import tempfile
from pathlib import Path

AGY = shutil.which("agy") or str(Path.home() / ".local/bin/agy")
WORKDIR = Path(__file__).resolve().parent.parent.parent / "data" / "agy-blank"  # keep empty: agy indexes its cwd
MODELS = {"fast": "gemini-4-hydrogen-low", "balanced": "gemini-4-hydrogen-medium", "deep": "gemini-4-hydrogen-high"}
NO_TOOLS = "You are a text-only generator. Do not use tools, read files or browse. "
_ASK_SEM = asyncio.Semaphore(3)  # cap concurrent agy subprocesses to prevent CPU/RAM stampedes


class LLMError(RuntimeError):
    pass


def _extract_json(text: str):
    """agy may print prose before the schema JSON; take the last balanced top-level object/array."""
    dec = json.JSONDecoder()
    best, i = None, 0
    while i < len(text):
        if text[i] in "{[":
            try:
                obj, end = dec.raw_decode(text[i:])
                best, i = obj, i + end  # top-level value; skip its nested contents
                continue
            except json.JSONDecodeError:
                pass
        i += 1
    if best is None:
        raise LLMError("Model did not return JSON")
    return best


async def ask(prompt: str, *, schema: dict | None = None, model: str = "balanced", timeout: int = 300):
    """Return text, or parsed JSON when `schema` is given."""
    if not _HAS_AGY:  # keyless mock: answer without the agy CLI
        return _mock_ask(prompt, schema, model)
    WORKDIR.mkdir(parents=True, exist_ok=True)
    args = [AGY, "-p", NO_TOOLS + prompt, "--output-format", "json", "--model", MODELS.get(model, model)]
    tmp = None
    if schema:
        tmp = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
        json.dump(schema, tmp)
        tmp.close()
        args += ["--json-schema", tmp.name]
    async with _ASK_SEM:
        proc = await asyncio.create_subprocess_exec(
            *args, cwd=WORKDIR, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
        try:
            out, err = await asyncio.wait_for(proc.communicate(), timeout)
        except asyncio.TimeoutError:
            proc.kill()
            raise LLMError("Gemini timed out")
        finally:
            if tmp:
                Path(tmp.name).unlink(missing_ok=True)
    try:
        data = json.loads(out.decode())
    except json.JSONDecodeError:
        raise LLMError((err or out).decode(errors="replace")[:300] or "agy returned nothing")
    if data.get("status") != "SUCCESS":
        raise LLMError(str(data.get("error") or data.get("response") or "Gemini returned an error")[:300])
    text = data["response"]
    return _extract_json(text) if schema else text


async def stream(prompt: str, *, model: str = "balanced", timeout: int = 300):
    """Yield text deltas as Gemini writes them (agy stream-json)."""
    WORKDIR.mkdir(parents=True, exist_ok=True)
    proc = await asyncio.create_subprocess_exec(
        AGY, "-p", NO_TOOLS + prompt, "--output-format", "stream-json", "--model", MODELS.get(model, model),
        cwd=WORKDIR, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE, limit=1 << 22)
    got = False
    try:
        async with asyncio.timeout(timeout):
            assert proc.stdout
            async for raw in proc.stdout:
                try:
                    ev = json.loads(raw)
                except json.JSONDecodeError:
                    continue
                su = ev.get("step_update") or {}
                if su.get("step_type") == "agent_response" and su.get("text_delta"):
                    got = True
                    yield su["text_delta"]
                elif ev.get("event") in ("error", "result") and ev.get("error"):
                    raise LLMError(str(ev.get("error"))[:300])
    except TimeoutError:
        raise LLMError("Gemini timed out")
    finally:
        if proc.returncode is None:
            proc.kill()
        await proc.wait()
    if not got:
        err = (await proc.stderr.read()).decode(errors="replace")[:300] if proc.stderr else ""
        raise LLMError(err or "Gemini returned nothing")


# =====================================================================================
# Warm Antigravity session (ACP): one long-lived `agy acp` process, a fresh session per call.
# Skips the CLI's cold start every turn: first words in ~3-5 s instead of ~12 s.
# =====================================================================================
class _Acp:
    def __init__(self):
        self.proc: asyncio.subprocess.Process | None = None
        self.lock = asyncio.Lock()
        self.next_id = 0
        self.pending: dict[int, asyncio.Future] = {}
        self.streams: dict[str, asyncio.Queue] = {}
        self.reader_task = None
        self.stderr_tail: deque[str] = deque(maxlen=40)
        self.sessions_run = 0
        self.spares: list[str] = []  # sessions opened ahead of time: a new one costs ~4 s on a cold agy
        self._refilling = False

    async def _new_session(self) -> str:
        return (await self._call("session/new", {"cwd": str(WORKDIR), "mcpServers": []}, timeout=60))["sessionId"]

    async def _refill(self) -> None:
        if self._refilling or self.spares or not self.proc or self.proc.returncode is not None:
            return
        self._refilling = True  # two turns ending together must not both open a spare
        proc = self.proc
        try:
            sid = await self._new_session()
            if self.proc is proc:  # agy restarted meanwhile: the session belongs to the old process
                self.spares.append(sid)
        except Exception:
            pass
        finally:
            self._refilling = False

    async def prewarm(self) -> None:
        """Start agy and open a spare session now, so the next prompt starts at once."""
        await self.ensure()
        await self._refill()

    async def _start(self):
        self.spares = []  # sessions belong to the agy process they were opened in
        WORKDIR.mkdir(parents=True, exist_ok=True)
        self.proc = await asyncio.create_subprocess_exec(
            AGY, "acp", cwd=WORKDIR, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE, limit=1 << 24)
        self.reader_task = asyncio.get_running_loop().create_task(self._read())
        asyncio.get_running_loop().create_task(self._read_err())
        await self._call("initialize", {"protocolVersion": 1, "clientCapabilities": {}}, timeout=30)

    async def _read(self):
        assert self.proc and self.proc.stdout
        async for raw in self.proc.stdout:
            try:
                m = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if "id" in m and ("result" in m or "error" in m):
                fut = self.pending.pop(m["id"], None)
                if fut and not fut.done():
                    fut.set_result(m)
            elif m.get("method") == "session/update":
                p = m.get("params") or {}
                q = self.streams.get(p.get("sessionId"))
                u = p.get("update") or {}
                if q and u.get("sessionUpdate") == "agent_message_chunk":
                    c = u.get("content") or {}
                    if c.get("type") == "text":
                        q.put_nowait(c.get("text", ""))
            elif "id" in m and m.get("method"):  # the agent asks us something (tool permission etc.): always decline
                self._send({"jsonrpc": "2.0", "id": m["id"], "result": {"outcome": {"outcome": "cancelled"}}})
        for fut in self.pending.values():  # process died
            if not fut.done():
                fut.set_exception(LLMError("Gemini session ended"))
        self.pending.clear()

    async def _read_err(self):
        if not self.proc or not self.proc.stderr:
            return
        async for line in self.proc.stderr:
            self.stderr_tail.append(line.decode(errors='replace').strip())

    def _send(self, obj):
        assert self.proc and self.proc.stdin
        self.proc.stdin.write((json.dumps(obj) + "\n").encode())

    async def _call(self, method, params, timeout=300):
        self.next_id += 1
        i = self.next_id
        fut = asyncio.get_running_loop().create_future()
        self.pending[i] = fut
        self._send({"jsonrpc": "2.0", "id": i, "method": method, "params": params})
        if self.proc and self.proc.stdin:
            await self.proc.stdin.drain()
        m = await asyncio.wait_for(fut, timeout)
        if "error" in m:
            raise LLMError(str(m["error"].get("message") or m["error"])[:300])
        return m["result"]

    async def ensure(self):
        async with self.lock:
            if self.sessions_run >= 80 and not self.streams and self.proc and self.proc.returncode is None:
                self.proc.terminate()
                self.proc = None
                self.sessions_run = 0
            if not self.proc or self.proc.returncode is not None:
                self.sessions_run = 0
                await self._start()

    async def stream(self, prompt: str, model: str, timeout: int, images: list[dict] | None = None):
        await self.ensure()
        sid = self.spares.pop() if self.spares else await self._new_session()
        asyncio.get_running_loop().create_task(self._refill())  # the next prompt gets a ready session too
        self.sessions_run += 1
        # The model name alone does not set thinking: agy defaults to thought_level=high (thousands of hidden
        # thinking tokens before the first word). Set it explicitly: fast=low, balanced=medium, deep=high.
        full = MODELS.get(model, model)
        base, _, level = full.rpartition("-") if full.endswith(("-low", "-medium", "-high")) else (full, "", "low")
        await self._call("session/set_config_option", {"sessionId": sid, "configId": "model", "value": base}, timeout=30)
        await self._call("session/set_config_option", {"sessionId": sid, "configId": "thought_level", "value": level or "low"}, timeout=30)
        q: asyncio.Queue = asyncio.Queue()
        self.streams[sid] = q
        done = asyncio.get_running_loop().create_task(
            self._call("session/prompt", {"sessionId": sid, "prompt": [*(images or []), {"type": "text", "text": NO_TOOLS + prompt}]}, timeout))
        try:
            while True:
                getter = asyncio.ensure_future(q.get())
                finished, _ = await asyncio.wait({getter, done}, return_when=asyncio.FIRST_COMPLETED)
                if getter in finished:
                    yield getter.result()
                    continue
                getter.cancel()
                while not q.empty():
                    yield q.get_nowait()
                done.result()  # surface errors
                break
        finally:
            self.streams.pop(sid, None)
            if not done.done():
                done.cancel()


_acp = _Acp()      # reserved for live teaching turns, so background work never queues in front of you
_acp_bg = _Acp()   # studio, maps, question banks, sheets


async def prewarm() -> None:
    """Open the live-teaching session ahead of time (voice mode calls this when it connects)."""
    try:
        await _acp.prewarm()
    except Exception:
        pass
_cli_stream = stream


async def stream(prompt: str, *, model: str = "balanced", timeout: int = 300, images: list[dict] | None = None):  # noqa: F811
    if not _HAS_AGY:
        async for _d in _mock_stream(prompt, model=model, timeout=timeout):
            yield _d
        return
    """images: [{"type":"image","mimeType":"image/png","data":<base64>}] (photos of working, figure pages)."""
    from . import profile
    prompt = profile.adapt_current(prompt)  # a non-JEE chapter: JEE wording becomes subject-neutral
    got = False
    try:
        async for d in _acp.stream(prompt, model, timeout, images):
            got = True
            yield d
        if got:
            return
    except Exception:
        if got:
            raise
    async for d in _cli_stream(prompt, model=model, timeout=timeout):  # fall back to the plain CLI
        yield d



# ---------------- keyless mock (runs when the agy CLI is absent, e.g. on the Linux VM) ----------------

def _has_agy() -> bool:
    return bool(shutil.which("agy")) or (Path.home() / ".local/bin/agy").exists()

_HAS_AGY = _has_agy()

def _mock_seed(prompt: str, model: str) -> int:
    return int(hashlib.sha256((model + "|" + prompt).encode()).hexdigest()[:8], 16)

def _mock_context(prompt: str) -> tuple[str, str]:
    """Pull the concept line and the student's message out of a tutor prompt, best effort."""
    concept = student = ""
    for line in prompt.splitlines():
        if line.startswith("Current concept:") and not concept:
            concept = line.split(":", 1)[1].strip().rstrip(".").strip()
    if "\nStudent:" in prompt:
        student = prompt.split("\nStudent:", 1)[1].strip().splitlines()[0].strip()
    elif "\nSTUDENT:" in prompt:
        # teacher-turn prompts carry history and the current message as
        # "STUDENT: ..." (uppercase); the LAST one is the current message.
        student = prompt.rsplit("\nSTUDENT:", 1)[1].strip().splitlines()[0].strip()
    if student.startswith("["):
        student = ""  # start-of-chapter guidance, not a real question
    return concept, student

def _mock_text(prompt: str, model: str) -> str:
    concept, student = _mock_context(prompt)
    step = _mock_seed(prompt, model) % 5 + 1
    topic = concept or "this idea"
    asked = ' "%s"' % student if student else ""
    return ("Mock tutor (keyless mode): let's take %s one step at a time. You asked:%s "
            "hold the definition first, then check what changes in exactly this situation (step %d). "
            "The keyless mock keeps the conversation going; add a model key and the full teacher takes over."
            % (topic, asked, step))

def _mock_blocks(prompt: str, concept: str) -> list[dict]:
    excerpt = ""
    if "Excerpt:" in prompt:
        excerpt = " ".join(prompt.split("Excerpt:", 1)[1].split())[:280]
    explain = ("Mock lesson (keyless mode): we start with %s. %s"
               % (concept or "the core idea", excerpt or "Read the module page once, then we build the idea step by step."))
    recap = ("Mock recap: keep the definition of %s and where it applies." % (concept or "the idea"))
    return [{"type": "explain", "text": explain}, {"type": "recap", "text": recap}]

def _mock_ask(prompt: str, schema: dict | None, model: str):
    """Deterministic stand-in filling the schema's required keys; same idea as MockSarvam."""
    concept = _mock_context(prompt)[0]
    if not schema:
        return _mock_text(prompt, model)
    required = set(schema.get("required") or [])
    out: dict = {}
    for name, prop in (schema.get("properties") or {}).items():
        if name == "text":
            out[name] = _mock_text(prompt, model)
        elif name == "concept":
            out[name] = concept or "Mock concept"
        elif name == "blocks":
            out[name] = _mock_blocks(prompt, concept)
        elif name in required:
            t = prop.get("type")
            if "enum" in prop:
                out[name] = prop["enum"][0]
            elif t == "boolean":
                out[name] = False
            elif t in ("integer", "number"):
                out[name] = _mock_seed(prompt, model) % 10
            elif t == "array":
                out[name] = []
            else:
                out[name] = ""
    return out

async def _mock_stream(prompt: str, *, model: str = "balanced", timeout: int = 300, images=None):
    text = _mock_text(prompt, model)
    for i in range(0, len(text), 48):
        yield text[i:i + 48]


_cli_ask = ask


async def ask(prompt: str, *, schema: dict | None = None, model: str = "balanced", timeout: int = 300):  # noqa: F811
    """Warm session for everything; JSON is requested in the prompt and parsed, with the CLI's strict schema mode as fallback."""
    if not _HAS_AGY:
        return _mock_ask(prompt, schema, model)
    from . import profile
    prompt = profile.adapt_current(prompt)
    try:
        if schema:
            p = prompt + "\n\nReturn ONLY one JSON object (no prose, no code fences) matching this JSON Schema:\n" + json.dumps(schema)
            text = "".join([d async for d in _acp_bg.stream(p, model, timeout)])
            return _extract_json(text)
        return "".join([d async for d in _acp_bg.stream(prompt, model, timeout)])
    except Exception:
        return await _cli_ask(prompt, schema=schema, model=model, timeout=timeout)
