"""Manual self-rating: POST /api/review/{rid}/rate applies a human grade on top of the auto one."""
import tempfile, threading, time
from pathlib import Path

from fastapi.testclient import TestClient

from app import library, review


def _fresh_db(tmpname: str):
    old_path, old_local = library.DB_PATH, library._LOCAL
    tmp = Path(tempfile.mkdtemp(prefix=tmpname))
    library.DB_PATH = tmp / "rate.db"
    library._LOCAL = threading.local()
    try:
        yield review.db()
    finally:
        library.DB_PATH = old_path
        library._LOCAL = old_local


def _card(con, qcache: str | None = None) -> int:
    con.execute("INSERT INTO reviews(doc_id,concept,prompt,interval,due,card,idea,qcache) VALUES(1,'Physics','q',1,?,NULL,'Law of reflection',?)",
                (time.time() - 86400, qcache))
    con.commit()
    return con.execute("SELECT last_insert_rowid()").fetchone()[0]


def test_rate_again_schedules_soon_and_clears_qcache():
    con = next(_fresh_db("rate-a-"))
    rid = _card(con, qcache='{"question":"q","answer":"a"}')
    days = review.rate(con, rid, "again")
    assert days is not None and days < 2.0
    row = con.execute("SELECT qcache, due, interval FROM reviews WHERE id=?", (rid,)).fetchone()
    assert row["qcache"] is None
    assert row["due"] <= time.time() + 2 * 86400


def test_rate_rejects_bad_rating_and_missing_card():
    con = next(_fresh_db("rate-b-"))
    rid = _card(con)
    assert review.rate(con, rid, "nonsense") is None
    assert review.rate(con, 99999, "good") is None


def test_rate_route_overrides_and_reports_days():
    con = next(_fresh_db("rate-c-"))
    rid = _card(con)
    from app.main import app
    client = TestClient(app)
    resp = client.post(f"/api/review/{rid}/rate", json={"rating": "easy"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["days"] > 2.0
    miss = client.post("/api/review/99999/rate", json={"rating": "good"})
    assert miss.status_code == 404
