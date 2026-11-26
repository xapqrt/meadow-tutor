"""Lightweight in-process SSE pub/sub bus so the UI gets instant push updates without 4s polling."""
from __future__ import annotations

import asyncio
import json
from typing import AsyncIterator

_SUBS: set[tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]]] = set()


def publish(event: str, data: dict | None = None) -> None:
    """Broadcast an SSE event to all connected browsers (safe from sync or async threads)."""
    if not _SUBS:
        return
    payload = f"event: {event}\ndata: {json.dumps(data or {})}\n\n"
    for loop, q in list(_SUBS):
        if loop.is_closed():
            _SUBS.discard((loop, q))
            continue
        def _put(queue=q, msg=payload):
            if queue.full():
                try:
                    queue.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            try:
                queue.put_nowait(msg)
            except asyncio.QueueFull:
                pass
        try:
            loop.call_soon_threadsafe(_put)
        except RuntimeError:
            _SUBS.discard((loop, q))


async def subscribe() -> AsyncIterator[str]:
    """Yield SSE frames for one client, with periodic keepalive comments."""
    loop = asyncio.get_running_loop()
    q: asyncio.Queue[str] = asyncio.Queue(maxsize=64)
    entry = (loop, q)
    _SUBS.add(entry)
    try:
        yield "event: connected\ndata: {}\n\n"
        while True:
            try:
                yield await asyncio.wait_for(q.get(), timeout=25.0)
            except asyncio.TimeoutError:
                yield ": keepalive\n\n"
    finally:
        _SUBS.discard(entry)
