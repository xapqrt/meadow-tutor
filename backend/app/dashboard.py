"""Today screen and weak-spots dashboard: everything worth doing today, across all chapters."""
from __future__ import annotations

import time

from . import curriculum, studio, teacher, tutor


def _srs_due_today() -> int:
    """SRS cards due right now (overdue folded into today), so the desk headline
    counts the deck's real work, not just legacy chapter reviews."""
    try:
        from . import sarvam_features as sf
        from .sarvam_routes import _store

        fc = sf.due_forecast(sf.SRS(_store("sarvam_cards.json")), days=1)
        counts = fc.get("counts") or []
        return int(counts[0]) if counts else 0
    except Exception:
        return 0


def today() -> dict:
    con = teacher.db()
    curriculum.db()
    now = time.time()
    cdb = curriculum.db()
    fails = {r["doc_id"]: r["error"] for r in cdb.execute("SELECT doc_id, error FROM build_fail WHERE what='map'")}
    builtmap = {r["doc_id"] for r in cdb.execute(
        "SELECT bf.doc_id FROM built bf WHERE bf.what='map' AND NOT EXISTS "
        "(SELECT 1 FROM concepts c WHERE c.doc_id=bf.doc_id)")}
    chapters = []
    for c in tutor.chapters():
        cmap = curriculum.concept_map(c["id"])
        nxt = next((x for x in cmap if x["status"] != "mastered"), None)
        chapters.append({**c,
                         "map_total": len(cmap), "map_mastered": sum(x["status"] == "mastered" for x in cmap),
                         "map_error": fails.get(c["id"]) or ("map came back empty - no working model?" if c["id"] in builtmap else None),
                         "next": nxt["name"] if nxt else None,
                         "due": con.execute("SELECT COUNT(*) FROM reviews WHERE doc_id=? AND due<=?", (c["id"], now)).fetchone()[0],
                         "bank": con.execute("SELECT COUNT(*) FROM questions WHERE chapter_doc=?", (c["id"],)).fetchone()[0]})
    week = []
    for d in range(6, -1, -1):
        day = time.strftime("%Y-%m-%d", time.localtime(now - d * 86400))
        right = con.execute("SELECT COUNT(*) FROM events WHERE kind IN ('answer_right','cts_done','review_done','concept_done') "
                            "AND date(ts,'unixepoch','localtime')=?", (day,)).fetchone()[0]
        msgs = con.execute("SELECT COUNT(*) FROM messages WHERE role='student' AND date(ts,'unixepoch','localtime')=?", (day,)).fetchone()[0]
        week.append({"day": day, "label": time.strftime("%a", time.localtime(now - d * 86400)), "right": right, "messages": msgs})
    names = {c["id"]: c["chapter"] for c in chapters}
    weak = [{**dict(r), "chapter": names.get(r["doc_id"], "")} for r in con.execute(
        "SELECT doc_id, name, evidence, count FROM misconceptions WHERE resolved=0 ORDER BY count DESC, ts DESC LIMIT 8")]
    tags = [dict(r) for r in con.execute(
        "SELECT COALESCE(NULLIF(tag,''),'Untagged') tag, COUNT(*) n FROM mistakes GROUP BY 1 ORDER BY n DESC LIMIT 8")]
    shaky = [{**dict(r), "chapter": names.get(r["doc_id"], "")} for r in con.execute(
        "SELECT doc_id, concept, p FROM skills WHERE p < 0.6 ORDER BY p LIMIT 6")]
    return {"chapters": chapters, "week": week, "weak": weak, "tags": tags, "shaky": shaky,
            "due_total": sum(c["due"] for c in chapters) + _srs_due_today(), "goal": tutor.goal_status().get("goal"), **studio.stats()}
