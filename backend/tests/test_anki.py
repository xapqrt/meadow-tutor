"""Anki/CSV export: what leaves the deck, and that the .apkg is a real Anki file."""
import csv
import io
import sqlite3
import zipfile

from fastapi.testclient import TestClient

from app import anki, main, review


def _seed_cards():
    review.sync(3)  # cards for every taught/checked idea the conftest seed made
    if not review.db().execute("SELECT 1 FROM reviews WHERE doc_id=3 AND concept=?", (review.SAVED,)).fetchone():
        review.add_saved(3, "Remember: the sum of a Pascal row is 2 to the n.")


def test_export_counts_only_real_cards(fake_llm):
    _seed_cards()
    out = anki.export_apkg(3)
    assert not out.get("error")
    assert out["count"] == 3  # taught: Alpha rule; checked: Gamma trick; + the saved note
    raw = open(out["path"], "rb").read()
    assert raw[:2] == b"PK"
    z = zipfile.ZipFile(io.BytesIO(raw))
    assert any(n.startswith("collection.anki") for n in z.namelist())


def test_apkg_holds_the_notes(fake_llm, tmp_path):
    _seed_cards()
    out = anki.export_apkg(3)
    z = zipfile.ZipFile(io.BytesIO(open(out["path"], "rb").read()))
    name = next(n for n in z.namelist() if n.startswith("collection.anki"))
    col = tmp_path / "col"
    col.write_bytes(z.read(name))
    n = sqlite3.connect(str(col)).execute("SELECT COUNT(*) FROM notes").fetchone()[0]
    assert n == out["count"] == 3


def test_csv_round_trip(fake_llm):
    _seed_cards()
    out = anki.export_csv(3)
    rows = list(csv.DictReader(open(out["path"], encoding="utf-8")))
    assert len(rows) == 3
    fronts = [r["front"] for r in rows]
    assert "Explain the idea: Alpha rule" in fronts
    assert any("Gamma trick" in f for f in fronts)
    saved = [r for r in rows if r["front"].startswith("Remember")]
    assert len(saved) == 1 and "Pascal" in saved[0]["front"]


def test_export_endpoint(fake_llm):
    _seed_cards()
    r = TestClient(main.app).get("/api/anki/export")
    assert r.status_code == 200
    assert "filename=" in r.headers.get("content-disposition", "")


def test_no_cards_errors(fake_llm):
    assert anki.export_apkg(999).get("error")
