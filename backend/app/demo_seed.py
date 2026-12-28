"""Fresh-clone demo seed: when the library is empty, seed one small real chapter
(Physics - Optics) so the desk, demo tour and due-next view open on content instead
of an empty screen. README promises mock study data; this makes that true."""
from __future__ import annotations

import json
import time

from . import ledger, library, tutor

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
    con.execute("INSERT INTO prefs(k,v) VALUES('demo_seeded','1')")
    con.commit()
    return True
