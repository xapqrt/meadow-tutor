"""Backfill: demo DBs seeded before review cards existed open the Review view on a real card too."""
import asyncio
import threading
import tempfile
from pathlib import Path

from app import demo_seed, library, review


def _fresh(tmpname: str):
    old_path, old_local = library.DB_PATH, library._LOCAL
    tmp = Path(tempfile.mkdtemp(prefix=tmpname))
    library.DB_PATH = tmp / "bf.db"
    library._LOCAL = threading.local()
    return old_path, old_local


def test_backfills_reviews_when_missing():
    old_path, old_local = _fresh("bf-a-")
    try:
        assert demo_seed.seed_if_empty() is True
        rcon = review.db()
        rcon.execute("DELETE FROM reviews")
        rcon.commit()
        assert demo_seed.backfill_review_cards() is True
        assert len(review.due_cards(rcon)) >= 3
        nxt = asyncio.run(review.next_card())
        assert nxt["done"] is False
        assert nxt.get("question")
    finally:
        library.DB_PATH = old_path
        library._LOCAL = old_local


def test_noop_when_reviews_exist():
    old_path, old_local = _fresh("bf-b-")
    try:
        assert demo_seed.seed_if_empty() is True
        before = len(review.due_cards(review.db()))
        assert demo_seed.backfill_review_cards() is False
        assert len(review.due_cards(review.db())) == before
    finally:
        library.DB_PATH = old_path
        library._LOCAL = old_local


def test_noop_when_unseeded():
    old_path, old_local = _fresh("bf-c-")
    try:
        assert demo_seed.backfill_review_cards() is False
    finally:
        library.DB_PATH = old_path
        library._LOCAL = old_local
