"""Regression for the boot wart: a fresh DB gets d.enabled from birth.

The 1115 fire caught a fresh clone booting with \"resume reading failed: no such
column: d.enabled\" (the base schema lacked the column sources.py adds later;
the resume path ran first). The base schema now carries it.
"""
import threading
import tempfile
from pathlib import Path

from app import library, tutor


def test_fresh_db_has_enabled_and_upgradable_query_runs():
    old_path, old_local = library.DB_PATH, library._LOCAL
    tmp = Path(tempfile.mkdtemp(prefix="lib-schema-"))
    try:
        library.DB_PATH = tmp / "fresh.db"
        library._LOCAL = threading.local()
        con = library.db()
        cols = [r[1] for r in con.execute("PRAGMA table_info(documents)")]
        assert "enabled" in cols
        assert con.execute(tutor._UPGRADABLE).fetchone() is None
    finally:
        library.DB_PATH = old_path
        library._LOCAL = old_local


def test_legacy_db_backfills_enabled():
    """A DB created before enabled existed must self-migrate on first connect: the resume path ran
    _UPGRADABLE at boot and logged \"resume reading failed: no such column: d.enabled\" instead."""
    old_path, old_local = library.DB_PATH, library._LOCAL
    tmp = Path(tempfile.mkdtemp(prefix="lib-schema-legacy-"))
    try:
        import sqlite3
        tmp_db = tmp / "legacy.db"
        con = sqlite3.connect(tmp_db)
        con.execute("CREATE TABLE documents(id INTEGER PRIMARY KEY, sha TEXT UNIQUE, name TEXT, path TEXT,"
                    " kind TEXT, subject TEXT, chapter TEXT, pages INTEGER, added REAL DEFAULT (strftime(\x27%s\x27,\x27now\x27)))")
        con.execute("CREATE TABLE pages(doc_id INTEGER, n INTEGER, text TEXT, method TEXT, garbled INTEGER,"
                    " clean TEXT, review INTEGER DEFAULT 0, PRIMARY KEY(doc_id, n))")
        con.execute("INSERT INTO documents(sha,name,kind,subject,chapter,pages) VALUES(\x27legacy\x27,\x27Legacy book\x27,\x27pdf\x27,\x27phy\x27,\x27optics\x27,1)")
        con.execute("INSERT INTO pages(doc_id,n,method) VALUES(1,1,\x27textlayer\x27)")
        con.commit()
        con.close()
        library.DB_PATH = tmp_db
        library._LOCAL = threading.local()
        migrated = library.db()
        assert "enabled" in [r[1] for r in migrated.execute("PRAGMA table_info(documents)")]
        assert migrated.execute(tutor._UPGRADABLE).fetchone() is None
    finally:
        library.DB_PATH = old_path
        library._LOCAL = old_local
