"""Fresh-clone demo seed: when the library is empty, seed one small real chapter
(Physics - Optics) so the desk, demo tour and due-next view open on content instead
of an empty screen. README promises mock study data; this makes that true."""
from __future__ import annotations

import json
import time

from . import ledger, library, review, tutor

_PAGES = {
    1: "Light travels in straight lines called rays. When a ray hits a smooth surface it bounces back, which is reflection.",
    2: "The law of reflection says the angle of incidence equals the angle of reflection, both measured from the normal.",
    3: "A plane mirror forms a virtual image of the same size, as far behind the mirror as the object is in front.",
    4: "Spherical mirrors curve: concave mirrors converge rays, convex mirrors spread them out.",
    5: "The mirror formula 1/v + 1/u = 1/f connects image distance v, object distance u and focal length f.",
    6: "Light bends when it passes between media of different speeds. This bending is refraction.",
    7: "Snell's law says n1 sin i = n2 sin r, where n is the refractive index of each medium.",
    8: "The refractive index n = c/v compares the speed of light in vacuum with its speed in the medium.",
    9: "Total internal reflection happens beyond the critical angle, which is how optical fibres guide light.",
    10: "A lens refracts light twice. A converging lens brings parallel rays to a focus; a diverging lens spreads them.",
    11: "The thin lens formula 1/v - 1/u = 1/f locates the image formed by a thin lens.",
    12: "Lens power P = 1/f is measured in dioptres, and powers of thin lenses in contact simply add.",
    13: "A prism splits white light into colours because refractive index depends on wavelength. This is dispersion.",
    14: "A rainbow is dispersion plus total internal reflection inside raindrops, with red on the outside of the arc.",
}

_LESSONS = [(1, 5, "Reflection"), (6, 14, "Refraction and lenses")]
_SKILLS = [("Law of reflection", 0.72, 4), ("Snell's law", 0.55, 3),
           ("Thin lens formula", 0.45, 2), ("Dispersion", 0.6, 1)]
_IDEAS = [
    ("Ray optics", "Law of reflection", "Angle of incidence equals angle of reflection", 2, "taught"),
    ("Ray optics", "Snell's law", "n1 sin i = n2 sin r", 7, "todo"),
    ("Lenses", "Thin lens formula", "1/v - 1/u = 1/f", 11, "todo"),
    ("Lenses", "Power of a lens", "P = 1/f in dioptres", 12, "todo"),
]


def _seed(con, doc_id: int) -> None:
    for n, text in sorted(_PAGES.items()):
        con.execute("INSERT INTO pages(doc_id,n,text,clean) VALUES(?,?,?,?)",
                    (doc_id, n, text, text))
    for sp, ep, concept in _LESSONS:
        con.execute("INSERT INTO lessons(doc_id,start_page,end_page,data,ts) VALUES(?,?,?,?,?)",
                    (doc_id, sp, ep, json.dumps({"concept": concept, "blocks": []}), time.time()))
    for concept, p, attempts in _SKILLS:
        con.execute("INSERT OR IGNORE INTO skills(doc_id,concept,p,attempts) VALUES(?,?,?,?)",
                    (doc_id, concept, p, attempts))
    for i, (cgroup, name, statement, page, status) in enumerate(_IDEAS):
        con.execute("INSERT INTO ideas(doc_id,concept,idx,name,statement,page,status,ts) VALUES(?,?,?,?,?,?,?,?)",
                    (doc_id, cgroup, i, name, statement, page, status, 0))


def _seed_review_cards(doc_id: int) -> None:
    """Plant a few overdue review cards (with ready questions cached) so the Review view opens on a real card instead of Nothing due."""
    con = review.db()
    due_cards = [
        ("Physics", "Law of reflection: Angle of incidence equals angle of reflection", 2.0, "Law of reflection",
         "A ray strikes a plane mirror at 30 degrees to the mirror surface. What angle does the reflected ray make with the normal?",
         "60 degrees - the angle of incidence equals the angle of reflection, and both are measured from the normal, not the surface."),
        ("Physics", "Snell's law: n1 sin i = n2 sin r", 1.0, "Snell's law",
         "Light passes from air into water (n = 1.33) at 45 degrees to the normal. Find the angle of refraction (sin 45 = 0.707).",
         "About 32 degrees: sin r = 0.707 / 1.33 = 0.53, so r = arcsin(0.53)."),
        ("Physics", "Thin lens formula: 1/v - 1/u = 1/f", 0.25, "Thin lens formula",
         "An object sits 30 cm from a converging lens of focal length 10 cm. How far from the lens does the image form?",
         "15 cm behind the lens: 1/v = 1/10 - 1/30 = 1/15, so v = 15 cm (real image)."),
    ]
    for concept, prompt, overdue_days, idea, q, a in due_cards:
        qcache = json.dumps({"question": q, "answer": a, "hint": "Work from the law in the prompt.",
                             "solution": a})
        con.execute("INSERT INTO reviews(doc_id,concept,prompt,interval,due,card,idea,qcache) VALUES(?,?,?,?,?,?,?,?)",
                    (doc_id, concept, prompt, 1, time.time() - overdue_days * 86400, None, idea, qcache))
    con.commit()


def backfill_review_cards() -> bool:
    """Heal demo DBs seeded before review cards existed: plant the cards once when reviews is empty."""
    library.db()
    tutor.db()
    ledger.db()
    con = library.db()
    if not con.execute("SELECT v FROM prefs WHERE k='demo_seeded'").fetchone():
        return False
    rcon = review.db()
    if rcon.execute("SELECT COUNT(*) c FROM reviews").fetchone()["c"]:
        return False
    doc = con.execute("SELECT id FROM documents WHERE sha='demo-seed-optics'").fetchone()
    if not doc:
        return False
    _seed_review_cards(doc["id"])
    return True


def seed_if_empty() -> bool:
    """Seed the demo chapter only into an empty library, and only once."""
    library.db()
    tutor.db()
    ledger.db()
    con = library.db()
    n = con.execute("SELECT COUNT(*) c FROM documents").fetchone()["c"]
    if n:
        return False
    if con.execute("SELECT v FROM prefs WHERE k='demo_seeded'").fetchone():
        return False
    cur = con.execute("INSERT INTO documents(sha,name,path,kind,subject,chapter,pages) VALUES(?,?,?,?,?,?,?)",
                      ("demo-seed-optics", "Optics (demo notes)", "demo/optics", "module",
                       "Physics", "Optics", len(_PAGES)))
    _seed(con, cur.lastrowid)
    _seed_review_cards(cur.lastrowid)
    con.execute("INSERT INTO prefs(k,v) VALUES('demo_seeded','1')")
    con.commit()
    return True


_QID_TIMING = (("q3", 11.0, "q7", 94.0), ("q5", 9.0, "q2", 108.0), ("q2", 12.0, "q8", 88.0))


def _demo_qid_timing(i: int) -> dict:
    """Deterministic fastest/slowest per-question summary for the demo mocks
    (0800 fire): the qid-timing chip needs data to render, so planted rows and
    previously planted stores both carry it."""
    fq, fs, sq, ss = _QID_TIMING[i % len(_QID_TIMING)]
    return {"fastest_qid": fq, "fastest_seconds": fs,
            "slowest_qid": sq, "slowest_seconds": ss}


_DEMO_ELAPSED = (2520.0, 2340.0, 2280.0)  # 42/39/38 min: improving pace across the three planted mocks


def _demo_elapsed(i: int) -> dict:
    """0945 fire (queue card 154): the pace-delta chip needs consecutive rows
    with submit-time elapsed captures to render on the demo, so planted rows
    carry them (decreasing times = improving pace). Demo plants only: a row
    that already has an elapsed_seconds is a real submission and never stamped."""
    return {"elapsed_seconds": _DEMO_ELAPSED[i % len(_DEMO_ELAPSED)]}


def _backfill_demo_qid_timing(store, data) -> bool:
    """A demo store planted by the pre-0800 seed lacks the qid-timing fields;
    stamp them onto planted-style rows (no elapsed_seconds, so never a real
    submission) and the chip renders on the live demo without a fresh boot."""
    exams = data.get("exams") or []
    changed = False
    i = 0
    for e in exams:
        if (isinstance(e, dict) and e.get("per_subject")
                and e.get("name", "").startswith("JEE Mock Test")
                and e.get("elapsed_seconds") is None):
            stamp = {}
            if e.get("fastest_qid") is None:
                stamp.update(_demo_qid_timing(i))
            stamp.update(_demo_elapsed(i))
            e.update(stamp)
            i += 1
            changed = True
    if changed:
        store.write(data)
    return changed


def seed_mock_history() -> bool:
    """Fresh stranger demo: when the exam store has no mock rows, plant three
    dated mock tests (streak ends today, trend up) so the greeting chips show
    on a fresh boot; demo boots start a fresh store (0330 fire). Skipped when
    JEE_DB is set, so a real user's store is never planted."""
    import os
    if os.environ.get("JEE_DB"):
        return False
    from .sarvam_routes import _exam_store
    store = _exam_store()
    data = store.read()
    exams = data.get("exams") or []
    if any(isinstance(e, dict) and e.get("per_subject") for e in exams):
        return _backfill_demo_qid_timing(store, data)
    from datetime import datetime, timedelta, timezone
    IST = timezone(timedelta(hours=5, minutes=30))  # no DST; fixed offset beats a tzdata dep (uv venvs lack it)
    now = datetime.now(IST)
    rows = []
    for i, (days_back, phy, chem, maths) in enumerate(((2, 3, 1, 4), (1, 4, 2, 4), (0, 5, 2, 5))):
        rows.append({"name": "JEE Mock Test",
                     "date": (now - timedelta(days=days_back)).isoformat(),
                     "score": phy + chem + maths, "max": 24, "minutes": 45,
                     "per_subject": {"physics": {"score": phy, "max": 8},
                                     "chemistry": {"score": chem, "max": 8},
                                     "maths": {"score": maths, "max": 8}},
                     **_demo_qid_timing(i), **_demo_elapsed(i)})
    data["exams"] = exams + rows
    if not data.get("targets"):
        data["targets"] = {"JEE": {"date": (now + timedelta(days=60)).date().isoformat()}}
    store.write(data)
    return True
