"""The teaching ledger: every idea in the chapter, whether it has been taught, and which ideas each CTS question needs.

The concept map is too coarse to keep a teacher honest ("Properties of Combinations" covers both symmetry and
Pascal's identity). So each concept is split into the ideas a student must be explicitly taught, every CTS question
is tagged with the ideas it needs, and a question is only READY once all of them have been taught.
Built once in the background (a few cheap model calls), then read every turn.
"""
from __future__ import annotations

import json
import re
import time

from . import library, curriculum, llm, style

SCHEMA = """
CREATE TABLE IF NOT EXISTS ideas(id INTEGER PRIMARY KEY, doc_id INTEGER, concept TEXT, idx INTEGER, name TEXT,
  statement TEXT, page INTEGER, status TEXT DEFAULT 'todo', ts REAL);
CREATE TABLE IF NOT EXISTS qneeds(qid INTEGER, idea_id INTEGER, PRIMARY KEY(qid, idea_id));
"""
STATUS = ("todo", "taught", "checked")  # checked = the student has used it correctly on their own
_NCR = re.compile(r"(?<![\^\w}\\])(\{[^{}]+\}|[a-z0-9]+)C_")


def tex(s: str) -> str:
    """Models often write nC_r or {n+1}C_r, which KaTeX shows as 'n+1C_r'; make it the usual {}^{n+1}C_r."""
    return _NCR.sub(lambda m: "{}^{" + m.group(1).strip("{}") + "}C_", s or "")


def _init_ledger(con):
    con.executescript(SCHEMA)
    con.execute("CREATE INDEX IF NOT EXISTS idx_ideas_doc_concept ON ideas(doc_id, concept, idx)")


def db():
    return library.db_init("ledger", _init_ledger, curriculum.db)


IDEAS_SCHEMA = {"type": "object", "properties": {"concepts": {"type": "array", "items": {"type": "object", "properties": {
    "concept": {"type": "string"}, "ideas": {"type": "array", "items": {"type": "object", "properties": {
        "name": {"type": "string"}, "statement": {"type": "string"}, "page": {"type": "integer"}},
        "required": ["name", "statement"]}}}, "required": ["concept", "ideas"]}}}, "required": ["concepts"]}


async def build_ideas(doc_id: int) -> None:
    con = db()
    cmap = curriculum.concept_map(doc_id)
    if not cmap:
        return
    old = {r["name"].lower(): r["status"] for r in con.execute("SELECT name, status FROM ideas WHERE doc_id=?", (doc_id,))}
    found: list[tuple[str, dict]] = []
    for i in range(0, len(cmap), 4):
        part = cmap[i:i + 4]
        blocks = []
        for c in part:
            rows = con.execute("SELECT n, clean FROM pages WHERE doc_id=? AND n BETWEEN ? AND ? AND clean IS NOT NULL "
                               "ORDER BY n", (doc_id, c["page_from"], c["page_to"])).fetchall()
            text = "\n".join("[p" + str(r["n"]) + "] " + re.sub(r"\s+", " ", r["clean"]) for r in rows)[:5000]
            blocks.append(f"=== CONCEPT: {c['name']} (pages {c['page_from']}-{c['page_to']}) ===\n{text}")
        prompt = ("You are planning a JEE course. For each concept below, list the IDEAS a student must be explicitly "
                  "taught before they can solve questions on it: each definition, formula, property, identity or "
                  "technique that a question could rely on, in teaching order. 2-7 per concept, atomic (one idea "
                  "each; a definition and a property that follows from it are separate ideas). name: short (max 6 "
                  "words); statement: the idea itself in one line with $LaTeX$; page: the module page that teaches it. "
                  "Use the concept names exactly as given.\n" + style.block(doc_id) + "\n" + "\n\n".join(blocks))
        try:
            data = await llm.ask(prompt, schema=IDEAS_SCHEMA, model="fast", timeout=420)
        except llm.LLMError:
            continue
        names = {c["name"].lower(): c["name"] for c in part}
        for c in data.get("concepts", []):
            cn = names.get(str(c.get("concept", "")).lower())
            if cn:
                found += [(cn, it) for it in c.get("ideas", []) if it.get("name")]
    if not found:
        return
    order = {c["name"]: c["idx"] for c in cmap}
    con.execute("DELETE FROM ideas WHERE doc_id=?", (doc_id,))
    for j, (cn, it) in enumerate(sorted(found, key=lambda x: order.get(x[0], 99))):
        con.execute("INSERT INTO ideas(doc_id,concept,idx,name,statement,page,status,ts) VALUES(?,?,?,?,?,?,?,?)",
                    (doc_id, cn, j, it["name"], tex(it.get("statement", "")), it.get("page"),
                     old.get(it["name"].lower(), "todo"), time.time()))
    con.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(?,?,?,?)", (doc_id, "ideas", len(found), time.time()))
    con.commit()
    await merge_duplicates(doc_id)
    await tag_needs(doc_id)


DUP_SCHEMA = {"type": "object", "properties": {"groups": {"type": "array", "items": {"type": "array", "items": {"type": "integer"}}}},
              "required": ["groups"]}


async def merge_duplicates(doc_id: int) -> None:
    """Ideas are listed a few concepts at a time, so the same fact can appear twice (e.g. Pascal's identity under two
    concepts). Fold each repeat into its first appearance, so learning it once counts everywhere."""
    con = db()
    ideas = con.execute("SELECT id, idx, name, statement, status FROM ideas WHERE doc_id=? ORDER BY idx", (doc_id,)).fetchall()
    if len(ideas) < 2:
        return
    prompt = ("Group ideas that state the SAME mathematical fact or technique (same identity in different notation or "
              "indexing counts as the same; a special case or a consequence is NOT the same). Return only groups of "
              "2 or more ids.\n\n" + "\n".join(f"#{i['id']} {i['name']}: {i['statement'][:160]}" for i in ideas))
    try:
        data = await llm.ask(prompt, schema=DUP_SCHEMA, model="balanced", timeout=300)
    except llm.LLMError:
        return
    by = {i["id"]: i for i in ideas}
    for g in data.get("groups", []):
        g = sorted({x for x in g if x in by}, key=lambda x: by[x]["idx"])
        if len(g) < 2:
            continue
        keep, drop = g[0], g[1:]
        best = max((by[x]["status"] for x in g), key=STATUS.index)
        con.execute("UPDATE ideas SET status=? WHERE id=?", (best, keep))
        for d in drop:
            con.execute("INSERT OR IGNORE INTO qneeds(qid, idea_id) SELECT qid, ? FROM qneeds WHERE idea_id=?", (keep, d))
            con.execute("DELETE FROM qneeds WHERE idea_id=?", (d,))
            con.execute("DELETE FROM ideas WHERE id=?", (d,))
    con.commit()


NEEDS_SCHEMA = {"type": "object", "properties": {"needs": {"type": "array", "items": {"type": "object", "properties": {
    "id": {"type": "integer"}, "ideas": {"type": "array", "items": {"type": "integer"}}},
    "required": ["id", "ideas"]}}}, "required": ["needs"]}


async def tag_needs(doc_id: int) -> None:
    """For every CTS question: the ideas (by id) a student must already know to solve it."""
    con = db()
    ideas = con.execute("SELECT id, concept, name, statement FROM ideas WHERE doc_id=? ORDER BY idx", (doc_id,)).fetchall()
    qs = con.execute("SELECT id, text, options FROM questions WHERE chapter_doc=?", (doc_id,)).fetchall()
    if not ideas or not qs:
        return
    valid = {i["id"] for i in ideas}
    catalogue = "\n".join(f"#{i['id']} [{i['concept']}] {i['name']}: {i['statement'][:140]}" for i in ideas)
    for k in range(0, len(qs), 25):
        part = qs[k:k + 25]
        prompt = ("For each question, list the ids of EVERY idea from the catalogue a student must already have been "
                  "taught to solve it (including ideas from earlier concepts; ignore plain algebra/arithmetic). "
                  "Think about the actual solution path, not just the topic.\n\nIDEA CATALOGUE:\n" + catalogue +
                  "\n\nQUESTIONS:\n" + "\n".join(f"id {q['id']}: {q['text'][:400]} {q['options'] or ''}" for q in part))
        try:
            data = await llm.ask(prompt, schema=NEEDS_SCHEMA, model="fast", timeout=420)
        except llm.LLMError:
            continue
        ids = {q["id"] for q in part}
        for n in data.get("needs", []):
            if n.get("id") in ids:
                con.execute("DELETE FROM qneeds WHERE qid=?", (n["id"],))
                for iid in set(n.get("ideas") or []) & valid:
                    con.execute("INSERT OR IGNORE INTO qneeds(qid,idea_id) VALUES(?,?)", (n["id"], iid))
        con.commit()
    con.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(?,?,?,?)", (doc_id, "needs", len(qs), time.time()))
    con.commit()


BACKFILL_SCHEMA = {"type": "object", "properties": {"taught": {"type": "array", "items": {"type": "integer"}},
                                                    "checked": {"type": "array", "items": {"type": "integer"}}},
                   "required": ["taught", "checked"]}


async def backfill(doc_id: int) -> None:
    """Read the conversation so far and record what has already been taught (run once, when the ledger is new)."""
    con = db()
    turns = con.execute("SELECT role, text FROM messages WHERE doc_id=? AND kind IN ('text','turn') ORDER BY id",
                        (doc_id,)).fetchall()
    ideas = con.execute("SELECT id, name, statement FROM ideas WHERE doc_id=? ORDER BY idx", (doc_id,)).fetchall()
    if turns and ideas:
        convo = "\n\n".join(f"{'STUDENT' if t['role'] == 'student' else 'TEACHER'}: "
                            + re.sub(r'```meta[\s\S]*?```', '', t['text'])[:1500] for t in turns)[-40000:]
        prompt = ("Here is a tutoring conversation and a catalogue of ideas. taught: ids of ideas the TEACHER actually "
                  "explained (not merely mentioned, and not ones only present in a question). checked: ids the "
                  "STUDENT then used correctly themselves. Be strict.\n\nIDEAS:\n" +
                  "\n".join(f"#{i['id']} {i['name']}: {i['statement'][:140]}" for i in ideas) + "\n\nCONVERSATION:\n" + convo)
        try:
            data = await llm.ask(prompt, schema=BACKFILL_SCHEMA, model="balanced", timeout=300)
            mark(doc_id, data.get("taught") or [], "taught")
            mark(doc_id, data.get("checked") or [], "checked")
        except llm.LLMError:
            return
    con.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(?,?,?,?)", (doc_id, "backfill", 1, time.time()))
    con.commit()


async def build_all(doc_id: int) -> None:
    con = db()
    if not con.execute("SELECT 1 FROM built WHERE doc_id=? AND what='ideas'", (doc_id,)).fetchone():
        await build_ideas(doc_id)
    elif not con.execute("SELECT 1 FROM built WHERE doc_id=? AND what='needs'", (doc_id,)).fetchone():
        from . import builders  # an agent reads the solutions to see what each question really needs
        if not await builders.needs(doc_id):
            await tag_needs(doc_id)
    if not con.execute("SELECT 1 FROM built WHERE doc_id=? AND what='backfill'", (doc_id,)).fetchone():
        await backfill(doc_id)


def needs_build(doc_id: int) -> bool:
    con = db()
    has = {r["what"] for r in con.execute("SELECT what FROM built WHERE doc_id=?", (doc_id,))}
    bank = con.execute("SELECT 1 FROM questions WHERE chapter_doc=? LIMIT 1", (doc_id,)).fetchone()
    return "map" in has and (not {"ideas", "backfill"} <= has or (bank is not None and "needs" not in has))


# ---------------- read / write every turn ----------------
def all_ideas(doc_id: int) -> list[dict]:
    return [dict(r) for r in db().execute("SELECT * FROM ideas WHERE doc_id=? ORDER BY idx", (doc_id,))]


def _ids(x) -> list[int]:
    """Idea ids as the model writes them: [5, "#6"], a lone 5 or "#5"; anything else is ignored."""
    if not isinstance(x, list):
        x = [x]
    out = []
    for i in x:
        if isinstance(i, str) and (m := re.fullmatch(r"\s*#?\s*(\d+)\s*", i)):
            i = int(m.group(1))
        if isinstance(i, int) and not isinstance(i, bool):
            out.append(i)
    return out


def mark(doc_id: int, ids, status: str) -> list[str]:
    """Record ideas as taught/checked (never downgrades checked -> taught). Returns the names that changed."""
    if status not in STATUS:
        return []
    con = db()
    changed, ids_ = [], []
    for i in _ids(ids):
        r = con.execute("SELECT name, status FROM ideas WHERE id=? AND doc_id=?", (i, doc_id)).fetchone()
        if r and STATUS.index(status) > STATUS.index(r["status"]):
            con.execute("UPDATE ideas SET status=?, ts=? WHERE id=?", (status, time.time(), i))
            changed.append(r["name"])
            ids_.append(i)
    con.commit()
    if ids_ and status != "todo":
        from . import review  # everything taught gets a spaced-review card, so it is not forgotten
        review.add_ideas(doc_id, ids_, status)
    return changed


def untaught(doc_id: int, ids) -> list[str]:
    """Names of the given ideas (ids or "#5") that are still not taught."""
    nums = _ids(ids)
    if not nums:
        return []
    q = ",".join("?" * len(nums))
    return [r["name"] for r in db().execute(f"SELECT name FROM ideas WHERE doc_id=? AND status='todo' AND id IN ({q}) "
                                            "ORDER BY idx", (doc_id, *nums))]


def missing_for(qid: int) -> list[dict]:
    """Ideas this question needs that have not been taught yet (empty = READY)."""
    return [dict(r) for r in db().execute(
        "SELECT i.id, i.name, i.concept FROM qneeds n JOIN ideas i ON i.id=n.idea_id "
        "WHERE n.qid=? AND i.status='todo' ORDER BY i.idx", (qid,))]


def tagged(qid: int) -> bool:
    return db().execute("SELECT 1 FROM qneeds WHERE qid=? LIMIT 1", (qid,)).fetchone() is not None


def prompt_text(doc_id: int, concept: str | None) -> str:
    ideas = all_ideas(doc_id)
    if not ideas:
        return ""
    names = [c["name"] for c in curriculum.concept_map(doc_id)]
    ci = names.index(concept) if concept in names else 0
    near = set(names[max(0, ci - 1):ci + 2])
    mark_ = {"todo": "[ ] not taught", "taught": "[t] taught", "checked": "[✓] taught + they used it"}
    lines, rest = [], {}
    for i in ideas:
        if i["concept"] in near:
            lines.append(f"#{i['id']} {mark_[i['status']]} · {i['concept']} · {i['name']}: {i['statement'][:120]}")
        else:
            d = rest.setdefault(i["concept"], [0, 0])
            d[0] += i["status"] != "todo"
            d[1] += 1
    other = "; ".join(f"{c} {a}/{b} taught" for c, (a, b) in rest.items())
    return ("TEACHING LEDGER (the source of truth for what you have taught; current and neighbouring concepts in full):\n"
            + "\n".join(lines) + (f"\nOther concepts: {other}" if other else ""))


def bank_lines(doc_id: int, bank: list[dict]) -> list[str]:
    """CTS questions marked READY or LOCKED (with what to teach first); ready ones first."""
    out = []
    for q in bank:
        miss = missing_for(q["id"])
        tag = ("READY" if tagged(q["id"]) else "UNCHECKED: work out what it needs yourself") if not miss else \
            "LOCKED, needs " + ", ".join(f"#{m['id']} {m['name']}" for m in miss) + " (not taught yet)"
        out.append((bool(miss), f"- id {q['id']} {q['label']} (page {q['page']}, difficulty {q['difficulty']}, "
                    f"concept {q['concept']}{', USED' if q['used'] else ''}) {tag}: {q['text'][:600]}"
                    + (f" | options: {q['options']}" if q['options'] else "")))
    out.sort(key=lambda x: x[0])
    return [l for _, l in out]


def summary(doc_id: int) -> dict:
    """For the Notebook: per concept, its ideas and their status."""
    ideas = all_ideas(doc_id)
    by: dict[str, list] = {}
    for i in ideas:
        by.setdefault(i["concept"], []).append({k: i[k] for k in ("id", "name", "statement", "status", "page")})
    return {"concepts": by, "taught": sum(i["status"] != "todo" for i in ideas), "total": len(ideas)}
