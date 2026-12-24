"""Quality reading pass, done by Gemini instead of a local model.

Gemini reads page images (grey JPEG, ~100 KB a page, 4 pages a request, 3 requests at a time) and writes Markdown
with LaTeX maths. A 36-page module takes about a minute and the Mac does almost nothing: it only renders the images.
This replaced a 1.8 GB PaddleOCR-VL model that ran on the Mac at ~10 s and 600 MB of RAM a page.

Order: pages the student is studying now, then scanned pages read only by the instant Vision pass, then text-layer
pages whose maths came out in pieces. Only documents the student said yes to (documents.ocr = 'yes').
"""
from __future__ import annotations

import asyncio
import base64
import re
import threading
import time

import pymupdf

from . import library

BATCH = 4      # pages per request
PARALLEL = 3   # requests at a time
DPI = 110      # small print still legible; ~100 KB a page as grey JPEG

NEXT = """
SELECT p.doc_id, p.n FROM pages p JOIN documents d ON d.id = p.doc_id
LEFT JOIN ocr_want w ON w.doc_id = p.doc_id AND w.n = p.n AND w.ts > ?
WHERE COALESCE(d.enabled, 1) = 1 AND d.ocr = 'yes'
  AND (p.clean IS NULL OR p.method = 'vision' OR (p.method = 'textlayer' AND p.garbled = 1))
ORDER BY w.ts IS NULL, w.ts DESC, p.clean IS NOT NULL, p.method = 'textlayer', d.kind != 'module', p.doc_id DESC, p.n
LIMIT 60"""

PROMPT = ("Transcribe these {k} textbook page images, in order, into Markdown. Write every formula, chemical equation, "
          "subscript and superscript in LaTeX ($...$ inline, $$...$$ display; \\rightleftharpoons for equilibrium "
          "arrows). Keep the wording exactly, tables as Markdown tables, and a figure as one line [Figure: what it shows]. "
          "Start each page with a line === PAGE <i> === (i = 1..{k}). No commentary.")

_thread: threading.Thread | None = None
_stop = threading.Event()
_lock = threading.Lock()


def running() -> bool:
    return _thread is not None and _thread.is_alive()


def start() -> None:
    """Run the pass in the background until nothing is left (safe to call often)."""
    global _thread
    with _lock:
        if running():
            return
        _stop.clear()
        _thread = threading.Thread(target=lambda: asyncio.run(_run()), daemon=True, name="cloudocr")
        _thread.start()


def stop() -> None:
    _stop.set()


def split_pages(text: str, k: int) -> list[str]:
    """The model's reply, cut back into its k pages (missing ones come back empty)."""
    parts = re.split(r"^\s*=+\s*PAGE\s+(\d+)\s*=+\s*$", text, flags=re.M | re.I)
    out = [""] * k
    for i in range(1, len(parts) - 1, 2):
        idx = int(parts[i]) - 1
        if 0 <= idx < k:
            out[idx] = parts[i + 1].strip()
    return out


def _image(pdfs: dict, path: str, n: int) -> dict:
    if path not in pdfs:
        pdfs[path] = pymupdf.open(path)
    pix = pdfs[path][n - 1].get_pixmap(dpi=DPI, colorspace=pymupdf.csGRAY)
    return {"type": "image", "mimeType": "image/jpeg", "data": base64.b64encode(pix.tobytes("jpg", jpg_quality=70)).decode()}


async def _run() -> None:
    from . import events, llm
    acp = llm._Acp()  # its own Gemini session, so reading never queues in front of the teacher
    con = library.db()
    pdfs: dict = {}
    tries: dict[tuple[int, int], int] = {}
    sem = asyncio.Semaphore(PARALLEL)
    offline = asyncio.Event()

    async def read(doc_id: int, ns: list[int]) -> None:
        async with sem:
            if _stop.is_set() or offline.is_set():
                return
            (path,) = con.execute("SELECT path FROM documents WHERE id=?", (doc_id,)).fetchone()
            imgs = [_image(pdfs, path, n) for n in ns]
            try:
                text = "".join([d async for d in acp.stream(PROMPT.format(k=len(ns)), "fast", 240, imgs)])
            except Exception as e:  # Gemini unreachable: stop for now (pages keep the instant text), try again later
                print("cloud reading failed", doc_id, ns, e, flush=True)
                offline.set()
                return
            for n, page in zip(ns, split_pages(text, len(ns))):
                if len(page) >= 20:
                    con.execute("UPDATE pages SET clean=?, method='gemini', garbled=0 WHERE doc_id=? AND n=?", (page, doc_id, n))
                else:
                    tries[(doc_id, n)] = tries.get((doc_id, n), 0) + 1
                    if tries[(doc_id, n)] >= 2:  # never loop on one page: keep what the instant pass read
                        con.execute("UPDATE pages SET clean=COALESCE(clean, ''), method='gemini-failed' WHERE doc_id=? AND n=?", (doc_id, n))
            con.commit()
            try:
                events.publish("chapter_update", {"doc_id": doc_id})
            except Exception:
                pass

    while not _stop.is_set() and not offline.is_set():
        rows = con.execute(NEXT, (time.time() - 1800,)).fetchall()
        if not rows:
            break
        by_doc: dict[int, list[int]] = {}
        for d, n in rows:
            by_doc.setdefault(d, []).append(n)
        jobs = [read(d, ns[i:i + BATCH]) for d, ns in by_doc.items() for i in range(0, len(ns), BATCH)]
        await asyncio.gather(*jobs[:PARALLEL * 2])  # a few batches, then look again: priorities may have changed
    if acp.proc and acp.proc.returncode is None:
        acp.proc.terminate()
