"""PDF library: ingest, classify, extract text (with OCR fallback), render pages.

Coaching PDFs are messy: math text comes out as one-symbol-per-line, and many pages are pure images.
So every page records how it was read and a `garbled` flag; the lesson pipeline later upgrades flagged
pages to Gemini-vision transcription (Markdown + LaTeX). Tesseract is the free fallback.
"""
from __future__ import annotations

import hashlib
import os
import re
import sqlite3
import threading
from contextlib import contextmanager
from typing import Callable
from pathlib import Path

import pymupdf

DATA = Path(__file__).resolve().parent.parent.parent / "data"
DB_PATH = Path(os.environ.get("JEE_DB") or DATA / "tutor.db")  # JEE_DB lets the eval harness use a copy
PAGES_DIR = DATA / "pages"

SCHEMA = """
CREATE TABLE IF NOT EXISTS documents(
  id INTEGER PRIMARY KEY, sha TEXT UNIQUE, name TEXT, path TEXT,
  kind TEXT, subject TEXT, chapter TEXT, pages INTEGER, added REAL DEFAULT (strftime('%s','now')),
  enabled INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS pages(
  doc_id INTEGER, n INTEGER, text TEXT, method TEXT, garbled INTEGER, clean TEXT,
  review INTEGER DEFAULT 0, PRIMARY KEY(doc_id, n));
"""


_LOCAL = threading.local()
_INIT_LOCK = threading.Lock()
_INIT_TAGS: set[tuple[str, str]] = set()


def _open_conn(path: Path) -> sqlite3.Connection:
    DATA.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path, timeout=30)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA busy_timeout=30000")
    con.execute("PRAGMA synchronous=NORMAL")
    con.execute("PRAGMA temp_store=MEMORY")
    con.execute("PRAGMA cache_size=-16000")
    con.execute("PRAGMA mmap_size=67108864")
    return con


def db() -> sqlite3.Connection:
    key = str(DB_PATH)
    con: sqlite3.Connection | None = getattr(_LOCAL, "con", None)
    if con is None or getattr(_LOCAL, "path", None) != key:
        if con is not None:
            try:
                con.close()
            except Exception:
                pass
        con = _open_conn(DB_PATH)
        _LOCAL.con = con
        _LOCAL.path = key
    else:
        try:
            con.execute("SELECT 1")
        except sqlite3.ProgrammingError:
            con = _open_conn(DB_PATH)
            _LOCAL.con = con
            _LOCAL.path = key
    init_key = (key, "library")
    if init_key not in _INIT_TAGS:
        with _INIT_LOCK:
            if init_key not in _INIT_TAGS:
                con.execute("PRAGMA journal_mode=WAL")
                con.executescript(SCHEMA)
                con.execute("CREATE INDEX IF NOT EXISTS idx_pages_doc_clean ON pages(doc_id) WHERE clean IS NOT NULL")
                try:  # OCR heats the Mac, so it runs only on documents the student said yes to (NULL: not asked yet)
                    con.execute("ALTER TABLE documents ADD COLUMN ocr TEXT")
                except sqlite3.OperationalError:
                    pass
                try:  # legacy DBs predate the enabled column; backfill it so the boot resume/OCR
                    con.execute("ALTER TABLE documents ADD COLUMN enabled INTEGER DEFAULT 1")  # queries never see it missing
                except sqlite3.OperationalError:
                    pass
                con.commit()
                _INIT_TAGS.add(init_key)
    return con


def db_init(tag: str, setup: Callable[[sqlite3.Connection], None], base: Callable[[], sqlite3.Connection] | None = None) -> sqlite3.Connection:
    con = (base or db)()
    init_key = (str(DB_PATH), tag)
    if init_key not in _INIT_TAGS:
        with _INIT_LOCK:
            if init_key not in _INIT_TAGS:
                setup(con)
                con.commit()
                _INIT_TAGS.add(init_key)
    return con


@contextmanager
def tx(getter: Callable[[], sqlite3.Connection] | None = None):
    con = (getter or db)()
    try:
        yield con
        con.commit()
    except Exception:
        con.rollback()
        raise


# ---------- classification ----------
KIND_RULES = [
    ("solution", r"solution|answer ?key|\bsol\b|hints? ?&? ?sol"),
    ("cts", r"\bcts\b|class ?test|\bdpp\b|practice sheet|assignment|workbook|worksheet|pyq|exercise|\bkpp\b|question bank|\bqb\b"),
    ("notes", r"formula|mind ?map|short ?notes?|handwritten|revision|cheat"),
    ("module", r"module|theory|arjuna|lakshya|yakeen|complete|chapter"),
]
SUBJECTS = {"physics": "Physics", "chemistry": "Chemistry", "maths": "Maths", "mathematics": "Maths"}


def classify_kind(name: str) -> str:
    low = name.lower()
    for kind, pat in KIND_RULES:
        if re.search(pat, low):
            return kind
    return "other"


def guess_subject_chapter(path: Path, root: Path | None) -> tuple[str | None, str | None]:
    """Use JEE/<Subject>/<Chapter>/file.pdf when the file lives in such a tree."""
    parts = [p for p in path.parts]
    for i, p in enumerate(parts):
        if p.lower() in SUBJECTS and i + 1 < len(parts) - 1:
            return SUBJECTS[p.lower()], parts[i + 1]
    return None, None


# ---------- text quality ----------
TEXT_OK = 120  # characters of text layer that make a page readable without OCR


def looks_garbled(text: str) -> bool:
    """Math PDFs often extract as one token per line ("1 | 2 | z | z"). Detect that."""
    lines = [l for l in text.splitlines() if l.strip()]
    if len(lines) < 8:
        return len(text.strip()) < 40
    short = sum(1 for l in lines if len(l.strip()) <= 2)
    return short / len(lines) > 0.35


def ocr_page(page: pymupdf.Page) -> str:
    import pytesseract
    from PIL import Image

    pix = page.get_pixmap(dpi=200)
    img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    return pytesseract.image_to_string(img)


# ---------- ingest ----------
def sha_of(path: Path) -> str:
    h = hashlib.sha1()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def ingest(path: Path, *, subject: str | None = None, chapter: str | None = None,
           kind: str | None = None, root: Path | None = None, ocr: bool = False) -> dict:
    """Add one PDF. Fast by default (no OCR); `ocr=True` runs tesseract on text-less pages."""
    path = path.expanduser().resolve()
    con = db()
    sha = sha_of(path)
    row = con.execute("SELECT id, kind, subject, chapter FROM documents WHERE sha=?", (sha,)).fetchone()
    if row:  # the same file again: say where it already lives, so the app can open that chapter
        return {"id": row["id"], "duplicate": True, "name": path.name, "kind": row["kind"], "subject": row["subject"], "chapter": row["chapter"]}
    g_sub, g_chap = guess_subject_chapter(path, root)
    subject, chapter = subject or g_sub, chapter or g_chap
    if not chapter:  # not in a Subject/Chapter folder: file by name, then by the first page's text
        from .syllabus import guess_chapter
        first = pymupdf.open(path)[0].get_text()
        s2, c2 = guess_chapter(path.name, first)
        subject, chapter = subject or s2, c2
    kind = kind or classify_kind(path.name)
    doc = pymupdf.open(path)
    cur = con.execute(
        "INSERT INTO documents(sha,name,path,kind,subject,chapter,pages) VALUES(?,?,?,?,?,?,?)",
        (sha, path.name, str(path), kind, subject, chapter, doc.page_count))
    doc_id = cur.lastrowid
    bad = 0
    for i, page in enumerate(doc):
        text, method = page.get_text().strip(), "text"
        garbled = looks_garbled(text)
        if garbled and ocr:
            text, method, garbled = ocr_page(page).strip(), "ocr", False
        bad += garbled
        # a real text layer is usable at once (instant "reading"); OCR only has to do scanned pages, and later
        # upgrades text pages whose maths came out in pieces
        clean = text if len(text) >= TEXT_OK else None
        con.execute("INSERT INTO pages(doc_id,n,text,method,garbled,clean) VALUES(?,?,?,?,?,?)",
                    (doc_id, i + 1, text, "textlayer" if clean else method, int(garbled), clean))
    con.commit()
    promoted = ensure_module(subject, chapter)
    if promoted == doc_id:
        kind = "module"
    return {"id": doc_id, "name": path.name, "kind": kind, "subject": subject, "chapter": chapter,
            "pages": doc.page_count, "needs_vision": bad}


def move_doc(doc_id: int, subject: str | None, chapter: str) -> dict:
    """Put a PDF into a chapter (files uploaded together belong together, even if one file's name gave no clue)."""
    con = db()
    con.execute("UPDATE documents SET subject=COALESCE(?, subject), chapter=? WHERE id=?", (subject, chapter, doc_id))
    con.commit()
    r = con.execute("SELECT subject FROM documents WHERE id=?", (doc_id,)).fetchone()
    ensure_module(r["subject"] if r else subject, chapter)
    return {"id": doc_id, "subject": r["subject"] if r else subject, "chapter": chapter}


def ensure_module(subject: str | None, chapter: str | None) -> int | None:
    """A chapter only exists once it has a module. If none of its PDFs is named like one ("energy and momentum.pdf"),
    its biggest PDF that is not a practice sheet or solutions becomes the module. Returns that doc's id, if changed."""
    if not chapter:
        return None
    con = db()
    if con.execute("SELECT 1 FROM documents WHERE kind='module' AND chapter=? AND COALESCE(subject,'')=COALESCE(?,'')",
                   (chapter, subject)).fetchone():
        return None
    r = con.execute("SELECT id FROM documents WHERE kind IN ('other','notes') AND chapter=? AND COALESCE(subject,'')=COALESCE(?,'') "
                    "ORDER BY pages DESC LIMIT 1", (chapter, subject)).fetchone()
    if not r:
        return None
    con.execute("UPDATE documents SET kind='module' WHERE id=?", (r["id"],))
    con.commit()
    return r["id"]


def render_page(doc_id: int, n: int, dpi: int = 130) -> Path:
    """PNG of one page (cached) — used for the viewer and for Gemini-vision transcription."""
    out = PAGES_DIR / str(doc_id) / f"{n}.png"
    if not out.exists():
        out.parent.mkdir(parents=True, exist_ok=True)
        con = db()
        path = con.execute("SELECT path FROM documents WHERE id=?", (doc_id,)).fetchone()["path"]
        pymupdf.open(path)[n - 1].get_pixmap(dpi=dpi).save(out)
    return out


def scan_folder(root: Path) -> list[dict]:
    return [ingest(p, root=root) for p in sorted(root.expanduser().rglob("*.pdf"))]

