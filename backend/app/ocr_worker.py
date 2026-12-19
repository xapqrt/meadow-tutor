"""Quality OCR worker: PaddleOCR-VL (MLX, Apple Silicon) -> Markdown + LaTeX, written into the pages table.

Runs in the separate `ocr/.venv` (has mlx-vlm), ONE process at a time, model loaded once:
    ocr/.venv/bin/python backend/app/ocr_worker.py            # queue mode: most important page first, until done
~5-9 s per page. Every page is already readable from the instant pass (text layer or Apple Vision); this worker
upgrades them (formulas, subscripts) in priority order:
  1. pages the student is studying right now (ocr_want, last 30 min)
  2. pages nobody could read yet (no text layer, Vision unavailable)
  3. Vision-read pages, modules first
  4. text-layer pages whose maths came out in pieces (practice sheets, solutions): last
Pages that look unreliable (Devanagari handwriting, runaway repetition, near-empty output) get review=1.
"""
import os
import re
import sqlite3
import sys
import time
from pathlib import Path

import pymupdf
from mlx_vlm import generate, load
from mlx_vlm.prompt_utils import apply_chat_template
from mlx_vlm.utils import load_config

MODEL = "mlx-community/PaddleOCR-VL-1.5-8bit"
DB = Path(os.environ.get("JEE_DB") or Path(__file__).resolve().parent.parent.parent / "data" / "tutor.db")

NEXT = """
SELECT p.doc_id, p.n FROM pages p JOIN documents d ON d.id = p.doc_id
LEFT JOIN ocr_want w ON w.doc_id = p.doc_id AND w.n = p.n AND w.ts > ?
WHERE COALESCE(d.enabled, 1) = 1 AND d.ocr = 'yes'
  AND (p.clean IS NULL OR p.method = 'vision' OR (p.method = 'textlayer' AND p.garbled = 1))
ORDER BY w.ts IS NULL, w.ts DESC,
         p.clean IS NOT NULL,
         p.method = 'textlayer',
         d.kind != 'module',
         p.doc_id DESC, p.n
LIMIT 1"""


def needs_review(text: str) -> bool:
    if len(text.strip()) < 15:
        return True
    if re.search(r"[ऀ-ॿ]", text):  # Devanagari: the model mangles Hindi handwriting
        return True
    words = text.split()
    return len(words) > 40 and len(set(words)) / len(words) < 0.25  # runaway repetition


def main() -> None:
    con = sqlite3.connect(DB, timeout=30)
    con.execute("CREATE TABLE IF NOT EXISTS ocr_want(doc_id INTEGER, n INTEGER, ts REAL, PRIMARY KEY(doc_id, n))")
    con.commit()
    model = proc = cfg = None
    pdfs: dict[int, pymupdf.Document] = {}
    while True:
        row = con.execute(NEXT, (time.time() - 1800,)).fetchone()
        if not row:
            return  # nothing left to upgrade: exit and free the ~1 GB model
        doc_id, n = row
        if model is None:
            model, proc = load(MODEL)
            cfg = load_config(MODEL)
        t = time.time()
        try:
            if doc_id not in pdfs:
                (path,) = con.execute("SELECT path FROM documents WHERE id=?", (doc_id,)).fetchone()
                pdfs[doc_id] = pymupdf.open(path)
            img = Path(f"/tmp/ocr_{doc_id}_{n}.png")
            pdfs[doc_id][n - 1].get_pixmap(dpi=150).save(img)
            prompt = apply_chat_template(proc, cfg, "OCR:", num_images=1)
            out = generate(model, proc, prompt, image=[str(img)], max_tokens=2500, temperature=0.0, verbose=False)
            text = (out.text if hasattr(out, "text") else str(out)).strip()
            img.unlink(missing_ok=True)
            con.execute("UPDATE pages SET clean=?, method='paddle', review=? WHERE doc_id=? AND n=?",
                        (text, int(needs_review(text)), doc_id, n))
        except Exception as e:  # never loop on a bad page: keep what the instant pass read and move on
            print(f"page {doc_id}:{n} failed: {e}", flush=True)
            con.execute("UPDATE pages SET clean=COALESCE(clean, ''), method='paddle-failed' WHERE doc_id=? AND n=?", (doc_id, n))
        con.commit()
        print(f"doc {doc_id} page {n} {time.time() - t:.1f}s", flush=True)


if __name__ == "__main__":
    if len(sys.argv) > 1:  # old per-document calls: treat them as "make sure the queue runs"
        pass
    main()
