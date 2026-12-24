"""Export the review deck to Anki (.apkg) or CSV: the same cards on any device, offline.

Idea cards export front = "Explain the idea: <name>", back = the statement (plus its concept);
cards the student saved from a lesson or once missed export front = the note itself. Tags carry
the chapter and concept. The export is a snapshot: the app's own FSRS scheduling keeps running.
"""
from __future__ import annotations

import csv
import time

from . import ledger, library, review

MODEL_ID = 1607392319   # fixed ids so a re-import updates cards instead of duplicating them
DECK_ID = 2059400110


def _rows(doc_id: int | None = None) -> list[dict]:
    con = review.db()
    q = "SELECT r.*, d.name AS chapter FROM reviews r LEFT JOIN documents d ON d.id=r.doc_id"
    args: tuple = ()
    if doc_id:
        q += " WHERE r.doc_id=?"
        args = (doc_id,)
    out = []
    for r in con.execute(q + " ORDER BY r.due", args).fetchall():
        idea = review._idea(con, r)
        if idea:
            back = ledger.tex(idea["statement"])
            if idea["concept"]:
                back += "\n\nConcept: " + idea["concept"]
            out.append({"front": "Explain the idea: " + idea["name"], "back": back,
                        "tags": [x for x in (r["chapter"], idea["concept"]) if x]})
        else:
            out.append({"front": ledger.tex(r["prompt"]), "back": "",
                        "tags": [r["chapter"]] if r["chapter"] else []})
    return out


def export_csv(doc_id: int | None = None) -> dict:
    rows = _rows(doc_id)
    if not rows:
        return {"error": "No review cards yet - learn something first."}
    exports = library.DATA / "exports"
    exports.mkdir(parents=True, exist_ok=True)
    path = exports / ("meadow-tutor-" + time.strftime("%Y%m%d") + ".csv")
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["front", "back", "tags"])
        for r in rows:
            w.writerow([r["front"], r["back"], " ".join(r["tags"])])
    return {"count": len(rows), "path": str(path), "name": path.name, "csv": True}


def export_apkg(doc_id: int | None = None) -> dict:
    """Anki package when genanki is installed (it is in requirements.txt); CSV otherwise."""
    rows = _rows(doc_id)
    if not rows:
        return {"error": "No review cards yet - learn something first."}
    try:
        import genanki
    except Exception:
        return export_csv(doc_id)
    model = genanki.Model(MODEL_ID, "Meadow basic",
                          fields=[{"name": "Front"}, {"name": "Back"}],
                          templates=[{"name": "Card 1", "qfmt": "{{Front}}",
                                      "afmt": "{{Front}}<hr id=answer>{{Back}}"}])
    deck = genanki.Deck(DECK_ID, "Meadow Tutor")
    for r in rows:
        deck.add_note(genanki.Note(model=model, fields=[r["front"], r["back"]], tags=r["tags"]))
    exports = library.DATA / "exports"
    exports.mkdir(parents=True, exist_ok=True)
    path = exports / ("meadow-tutor-" + time.strftime("%Y%m%d") + ".apkg")
    genanki.Package(deck).write_to_file(str(path))
    return {"count": len(rows), "path": str(path), "name": path.name, "csv": False}
