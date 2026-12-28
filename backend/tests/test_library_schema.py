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
