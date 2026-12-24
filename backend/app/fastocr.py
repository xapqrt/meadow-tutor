"""Reading PDFs fast, and never stuck.

Two passes:
1. Instant: pages with no usable text layer are read with Apple's on-device Vision OCR (ocr/vision-ocr, a tiny Swift
   tool, ~0.8 s per page, all pages in parallel). A whole scanned module is readable in well under a minute.
2. Quality: ONE PaddleOCR-VL worker (model loaded once) upgrades pages in strict priority order: pages the student
   is studying right now, then scanned module pages, then the rest; text-layer pages of practice sheets last.
   (Before: one worker per document, so a solutions PDF that was already readable could hold a module at 12%.)
"""
from __future__ import annotations

import json
import subprocess
import threading
import time
from pathlib import Path

from . import library

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "ocr" / "vision-ocr.swift"
BIN = ROOT / "ocr" / "vision-ocr"
_running: set[int] = set()
_procs: dict[int, subprocess.Popen] = {}
_lock = threading.Lock()


def binary() -> Path | None:
    """The Vision tool, compiled on first use (or after the source changed)."""
    if BIN.exists() and BIN.stat().st_mtime >= SRC.stat().st_mtime:
        return BIN
    try:
        subprocess.run(["/usr/bin/swiftc", "-O", str(SRC), "-o", str(BIN)], check=True, capture_output=True, timeout=180)
        return BIN
    except Exception as e:  # no Swift toolchain: the Paddle pass still reads everything, just slower
        print("vision-ocr build failed:", e, flush=True)
        return None


def unread(doc_id: int) -> list[int]:
    return [r[0] for r in library.db().execute("SELECT n FROM pages WHERE doc_id=? AND clean IS NULL ORDER BY n", (doc_id,))]


def read_now(doc_id: int) -> int:
    """Vision-read every unread page of a document; returns how many pages it filled. Safe to call repeatedly."""
    with _lock:
        if doc_id in _running:
            return 0
        _running.add(doc_id)
    try:
        todo = unread(doc_id)
        tool = binary() if todo else None
        if not todo or not tool:
            return 0
        r = library.db().execute("SELECT path FROM documents WHERE id=?", (doc_id,)).fetchone()
        if not r:
            return 0
        proc = subprocess.Popen([str(tool), r[0], ",".join(map(str, todo))], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        _procs[doc_id] = proc
        con = library.db()
        filled = 0
        assert proc.stdout
        for line in proc.stdout:  # pages arrive as they finish: each is usable at once
            try:
                page = json.loads(line)
            except json.JSONDecodeError:
                continue
            text = (page.get("text") or "").strip()
            # garbled=1 queues the page for the PaddleOCR-VL quality pass (formulas, subscripts)
            n = con.execute("UPDATE pages SET clean=?, method='vision', garbled=1 WHERE doc_id=? AND n=? AND clean IS NULL",
                            (text or " ", doc_id, page.get("n"))).rowcount
            con.commit()
            filled += n
        proc.wait(timeout=600)
        if filled:
            try:
                from . import events
                events.publish("chapter_update", {"doc_id": doc_id})
            except Exception:
                pass
        return filled
    finally:
        with _lock:
            _running.discard(doc_id)
            _procs.pop(doc_id, None)


def stop(doc_id: int) -> None:
    """The student said stop: end this document's Vision pass now."""
    p = _procs.get(doc_id)
    if p is not None and p.poll() is None:
        p.terminate()


def start(doc_id: int) -> None:
    """Vision pass in the background (upload returns at once), then make sure the quality worker is running."""
    def run() -> None:
        try:
            read_now(doc_id)
        except Exception as e:
            print("vision pass failed", doc_id, e, flush=True)
        from . import tutor
        tutor.kick_quality()
    threading.Thread(target=run, daemon=True).start()


def busy(doc_id: int | None = None) -> bool:
    with _lock:
        return bool(_running) if doc_id is None else doc_id in _running


def want(doc_id: int, lo: int, hi: int) -> None:
    """Pages the student is studying right now: the quality worker does these first."""
    con = library.db()
    con.execute("CREATE TABLE IF NOT EXISTS ocr_want(doc_id INTEGER, n INTEGER, ts REAL, PRIMARY KEY(doc_id, n))")
    now = time.time()
    con.executemany("INSERT OR REPLACE INTO ocr_want(doc_id,n,ts) VALUES(?,?,?)", [(doc_id, n, now) for n in range(lo, hi + 1)])
    con.commit()
