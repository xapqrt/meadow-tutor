"""Run the tutor on demand: macOS (launchd) holds the address and starts this the moment you open the page; after
IDLE_MIN quiet minutes with nothing in progress it shuts itself (and its Gemini sessions) down, so it costs
nothing while you are not using it. The next visit starts it again in a couple of seconds.

    python -m app.serve          # under launchd (socket handed over), or by hand (binds 127.0.0.1:8787 itself)
"""
from __future__ import annotations

import asyncio
import ctypes
import os
import socket
import time

import uvicorn

IDLE_MIN = float(os.environ.get("TUTOR_IDLE_MIN", "15"))
PORT = 8787


def _launchd_socket() -> socket.socket | None:
    """The listening socket launchd opened for us (plist key 'Listeners'), or None when run by hand."""
    try:
        lib = ctypes.CDLL("/usr/lib/libSystem.dylib")
        fds = ctypes.POINTER(ctypes.c_int)()
        cnt = ctypes.c_size_t()
        if lib.launch_activate_socket(b"Listeners", ctypes.byref(fds), ctypes.byref(cnt)) != 0 or not cnt.value:
            return None
        s = socket.socket(fileno=fds[0])
        s.setblocking(False)
        return s
    except Exception:
        return None


def busy() -> list[str]:
    """Work that must not be cut off by an idle shutdown."""
    from . import agent, curriculum, main, review, tutor
    out = []
    if main._running:
        out.append("a teaching reply")
    if curriculum._building:
        out.append("a chapter build")
    if tutor._ocr_busy():
        out.append("reading pages")
    if review._making:
        out.append("a review question")
    con = agent.db()
    if con.execute("SELECT 1 FROM jobs WHERE status IN ('running','queued') AND ts>?", (time.time() - 3 * 3600,)).fetchone():
        out.append("an agent job")
    return out


async def _watch(server: uvicorn.Server) -> None:
    from . import llm, main
    while not server.should_exit:
        await asyncio.sleep(30)
        if time.time() - main.last_request >= IDLE_MIN * 60 and not busy():
            print(f"idle for {IDLE_MIN:g} min: shutting down until the next visit", flush=True)
            for a in (llm._acp, llm._acp_bg):  # the warm Gemini sessions are separate processes
                if a.proc and a.proc.returncode is None:
                    a.proc.kill()
            server.should_exit = True


async def _run() -> None:
    from .main import app
    sock = _launchd_socket()
    config = uvicorn.Config(app, host="127.0.0.1", port=PORT, log_level="warning", access_log=False)
    server = uvicorn.Server(config)
    watcher = asyncio.create_task(_watch(server))
    try:
        await server.serve(sockets=[sock] if sock else None)
    finally:
        watcher.cancel()


if __name__ == "__main__":
    asyncio.run(_run())
