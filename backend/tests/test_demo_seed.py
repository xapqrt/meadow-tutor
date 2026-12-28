"""The demo seed: a fresh clone boots with one real chapter instead of an empty desk."""
import threading
import tempfile
from pathlib import Path

import pytest

from app import demo_seed, library, tutor


def test_seeds_empty_library_once():
    old_path, old_local = library.DB_PATH, library._LOCAL
    tmp = Path(tempfile.mkdtemp(prefix="demo-seed-"))
    try:
        library.DB_PATH = tmp / "fresh.db"
        library._LOCAL = threading.local()
        assert demo_seed.seed_if_empty() is True
        ch = tutor.chapters()
        assert len(ch) == 1
        assert ch[0]["chapter"] == "Optics"
        assert ch[0]["concepts"] == 2
        assert ch[0]["progress"] > 0 and ch[0]["mastery"] is not None
        assert demo_seed.seed_if_empty() is False  # idempotent
    finally:
        library.DB_PATH = old_path
        library._LOCAL = old_local


def test_leaves_a_used_library_alone():
    # the suite db is already seeded by conftest: seeding must be a no-op there
    assert demo_seed.seed_if_empty() is False


def test_seed_content_is_real_text():
    old_path, old_local = library.DB_PATH, library._LOCAL
    tmp = Path(tempfile.mkdtemp(prefix="demo-seed2-"))
    try:
        library.DB_PATH = tmp / "fresh2.db"
        library._LOCAL = threading.local()
        demo_seed.seed_if_empty()
        con = library.db()
        row = con.execute("SELECT clean FROM pages WHERE doc_id=(SELECT MIN(id) FROM documents) AND n=7").fetchone()
        assert "n1 sin i" in row["clean"]
    finally:
        library.DB_PATH = old_path
        library._LOCAL = old_local


def test_seed_review_cards_are_due():
    import asyncio
    from app import review
    old_path, old_local = library.DB_PATH, library._LOCAL
    tmp = Path(tempfile.mkdtemp(prefix="demo-seed3-"))
    try:
        library.DB_PATH = tmp / "fresh3.db"
        library._LOCAL = threading.local()
        assert demo_seed.seed_if_empty() is True
        con = review.db()
        assert len(review.due_cards(con)) >= 3
        nxt = asyncio.run(review.next_card())
        assert nxt["done"] is False
        assert nxt.get("question")
    finally:
        library.DB_PATH = old_path
        library._LOCAL = old_local
