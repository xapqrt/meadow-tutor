"""Sources: every PDF in a chapter, searchable (SQLite FTS5 over the OCR'd pages), NotebookLM-style."""
from __future__ import annotations

import re

from . import library, tutor

SCHEMA = """
CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(text, doc_id UNINDEXED, n UNINDEXED);
CREATE TABLE IF NOT EXISTS fts_done(doc_id INTEGER, n INTEGER, PRIMARY KEY(doc_id, n));
"""


def _init_sources(con):
    con.executescript(SCHEMA)
    try:
        con.execute("ALTER TABLE documents ADD COLUMN enabled INTEGER DEFAULT 1")
    except Exception:
        pass


def db():
    return library.db_init("sources", _init_sources, tutor.db)


def chapter_docs(con, doc_id: int, enabled_only: bool = False) -> list:
    d = con.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
    rows = con.execute("SELECT * FROM documents WHERE (chapter IS ? AND chapter IS NOT NULL) OR id=? ORDER BY "
                       "CASE kind WHEN 'module' THEN 0 WHEN 'cts' THEN 1 WHEN 'solution' THEN 2 ELSE 3 END, name",
                       (d["chapter"], doc_id)).fetchall()
    return [r for r in rows if r["enabled"] or not enabled_only]


def list_sources(doc_id: int) -> list[dict]:
    con = db()
    out = []
    for r in chapter_docs(con, doc_id):
        found = ""
        try:
            if r["kind"] == "module":
                n = con.execute("SELECT COUNT(*) FROM concepts WHERE doc_id=?", (r["id"],)).fetchone()[0]
                found = f"{n} concepts mapped" if n else ""
            elif r["kind"] == "cts":
                n = con.execute("SELECT COUNT(*) FROM questions WHERE doc_id=?", (r["id"],)).fetchone()[0]
                found = f"{n} questions indexed" if n else ""
        except Exception:
            pass
        out.append({"id": r["id"], "name": r["name"], "kind": r["kind"], "pages": r["pages"],
                    "enabled": bool(r["enabled"]), "ocr": tutor.ocr_progress(r["id"]), "found": found})
    return out


def _index(con, doc_ids: list[int]) -> None:
    """Add any newly OCR'd pages to the search index."""
    for did in doc_ids:
        rows = con.execute("SELECT p.n, p.clean FROM pages p LEFT JOIN fts_done f ON f.doc_id=p.doc_id AND f.n=p.n "
                           "WHERE p.doc_id=? AND p.clean IS NOT NULL AND f.n IS NULL", (did,)).fetchall()
        if rows:
            con.executemany("INSERT INTO pages_fts(text, doc_id, n) VALUES(?,?,?)", ((r["clean"], did, r["n"]) for r in rows))
            con.executemany("INSERT OR IGNORE INTO fts_done(doc_id,n) VALUES(?,?)", ((did, r["n"]) for r in rows))
    con.commit()


STOP = set("the a an of to in is and or for on with what why how do does can i me my you it this that be are "
           "explain teach show give make like im just about please question answer".split())


def search(doc_id: int, query: str, k: int = 5) -> list[dict]:
    """Best-matching pages across the chapter's enabled sources."""
    con = db()
    docs = chapter_docs(con, doc_id, enabled_only=True)
    _index(con, [d["id"] for d in docs])
    words = [w for w in re.findall(r"[a-zA-Z]{3,}|\d+", query.lower()) if w not in STOP][:12]
    if not words:
        return []
    names = {d["id"]: (d["name"], d["kind"]) for d in docs}
    q = " OR ".join(f'"{w}"' for w in words)
    ids = ",".join(str(i) for i in names) or "0"
    rows = con.execute(f"SELECT doc_id, n, snippet(pages_fts, 0, '', '', ' … ', 40) snip, text FROM pages_fts "
                       f"WHERE pages_fts MATCH ? AND doc_id IN ({ids}) ORDER BY bm25(pages_fts) LIMIT ?", (q, k)).fetchall()
    return [{"doc_id": r["doc_id"], "page": r["n"], "name": names[r["doc_id"]][0], "kind": names[r["doc_id"]][1],
             "snippet": r["snip"], "text": r["text"][:1800]} for r in rows]


def ensure_all_reading(doc_id: int) -> tuple[int, int]:
    """Make sure every source in the chapter is being OCR'd; returns (pages read, total pages)."""
    con = db()
    done = total = 0
    waiting = []
    busy = any(j.poll() is None for j in tutor._ocr_jobs.values())  # one OCR model at a time keeps the Mac responsive
    for d in chapter_docs(con, doc_id, enabled_only=True):
        p = tutor.ocr_progress(d["id"])
        done, total = done + p["done"], total + p["total"]
        if p["done"] < p["total"]:
            waiting.insert(0, d["id"])  # unread (scanned) pages first
        elif p.get("upgrade"):
            waiting.append(d["id"])  # then text pages whose maths needs a proper OCR pass
    if waiting and not busy:
        tutor.start_background_ocr(waiting[0])
    return done, total
