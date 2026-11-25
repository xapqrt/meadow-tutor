"""Local OCR worker: PaddleOCR-VL (MLX, Apple Silicon) -> Markdown + LaTeX, written into the pages table.

Runs in the separate `ocr/.venv` (has mlx-vlm), standalone:
    ocr/.venv/bin/python backend/app/ocr_worker.py <doc_id> [first_page last_page]
~5-9 s per page on an M-series Mac, model ~1 GB. Pages that look unreliable (Devanagari handwriting, runaway
repetition, near-empty output) get review=1 so a Gemini-vision repair pass touches only those.
"""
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
DB = Path(__file__).resolve().parent.parent.parent / "data" / "tutor.db"


def needs_review(text: str) -> bool:
    if len(text.strip()) < 15:
        return True
    if re.search(r"[ऀ-ॿ]", text):  # Devanagari: the model mangles Hindi handwriting
        return True
    words = text.split()
    return len(words) > 40 and len(set(words)) / len(words) < 0.25  # runaway repetition


def main() -> None:
    doc_id = int(sys.argv[1])
    con = sqlite3.connect(DB, timeout=30)
    path, total = con.execute("SELECT path, pages FROM documents WHERE id=?", (doc_id,)).fetchone()
    lo = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    hi = int(sys.argv[3]) if len(sys.argv) > 3 else total
    # scanned pages first; then text-layer pages whose maths extracted in pieces get a proper OCR pass
    todo = [n for (n,) in con.execute(
        "SELECT n FROM pages WHERE doc_id=? AND n BETWEEN ? AND ? AND (clean IS NULL OR (method='textlayer' AND garbled=1)) "
        "ORDER BY clean IS NOT NULL, n", (doc_id, lo, hi))]
    model, proc = load(MODEL)
    cfg = load_config(MODEL)
    pdf = pymupdf.open(path)
    for n in todo:
        t = time.time()
        img = Path(f"/tmp/ocr_{doc_id}_{n}.png")
        pdf[n - 1].get_pixmap(dpi=150).save(img)
        prompt = apply_chat_template(proc, cfg, "OCR:", num_images=1)
        out = generate(model, proc, prompt, image=[str(img)], max_tokens=2500, temperature=0.0, verbose=False)
        text = (out.text if hasattr(out, "text") else str(out)).strip()
        img.unlink(missing_ok=True)
        con.execute("UPDATE pages SET clean=?, method='paddle', review=? WHERE doc_id=? AND n=?",
                    (text, int(needs_review(text)), doc_id, n))
        con.commit()
        print(f"page {n}/{hi} {time.time() - t:.1f}s review={int(needs_review(text))}", flush=True)


if __name__ == "__main__":
    main()
