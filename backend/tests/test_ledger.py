"""The teaching ledger: notation, statuses, readiness of questions, and the full build for a brand-new chapter."""
import asyncio

from conftest import BINOMIAL
from app import curriculum, ledger


def run(c):
    return asyncio.run(c)


# ---------- notation ----------
def test_tex_fixes_model_notation():
    assert ledger.tex("$nC_r + nC_{r-1} = {n+1}C_r$") == "${}^{n}C_r + {}^{n}C_{r-1} = {}^{n+1}C_r$"
    assert ledger.tex("\\frac{nC_r}{nC_{r-1}}") == "\\frac{{}^{n}C_r}{{}^{n}C_{r-1}}"
    assert ledger.tex("$10C_4$") == "${}^{10}C_4$"


def test_tex_leaves_correct_notation_alone():
    for ok in ["^nC_r", "{}^nC_r", "{}^{n}C_r", "{^{n+1}C_{r+1}}", "TC_1", "", "plain words"]:
        assert ledger.tex(ok) == ok


def test_stored_statements_are_clean():
    bad = [i["statement"] for i in ledger.all_ideas(BINOMIAL) if ledger.tex(i["statement"]) != i["statement"]]
    assert bad == []


# ---------- statuses ----------
def test_mark_upgrades_only_and_parses_hash_ids(fresh_chapter, db):
    mod = fresh_chapter["mod"]
    i = db.execute("INSERT INTO ideas(doc_id,concept,idx,name,statement) VALUES(?,?,0,'X','x')", (mod, "Alpha")).lastrowid
    db.commit()
    assert ledger.mark(mod, [f"#{i}"], "taught") == ["X"]
    assert ledger.mark(mod, [i], "checked") == ["X"]
    assert ledger.mark(mod, [i], "taught") == []          # never downgrades
    assert ledger.mark(mod, ["junk", None, 999999], "taught") == []
    assert ledger.mark(mod, [i], "bogus") == []
    assert db.execute("SELECT status FROM ideas WHERE id=?", (i,)).fetchone()[0] == "checked"


def test_ideas_of_another_chapter_cannot_be_marked(fresh_chapter, db):
    other = db.execute("SELECT id FROM ideas WHERE doc_id=? AND status='todo' LIMIT 1", (BINOMIAL,)).fetchone()[0]
    assert ledger.mark(fresh_chapter["mod"], [other], "taught") == []


# ---------- readiness ----------
def _two_ideas(fc, db):
    mod = fc["mod"]
    a = db.execute("INSERT INTO ideas(doc_id,concept,idx,name,statement) VALUES(?,?,0,'alpha rule','a')", (mod, "Alpha")).lastrowid
    b = db.execute("INSERT INTO ideas(doc_id,concept,idx,name,statement) VALUES(?,?,1,'beta rule','b')", (mod, "Beta")).lastrowid
    db.execute("INSERT INTO qneeds VALUES(?,?)", (fc["q1"], a))
    db.executemany("INSERT INTO qneeds VALUES(?,?)", [(fc["q2"], a), (fc["q2"], b)])
    db.commit()
    return a, b


def test_question_locked_until_every_needed_idea_is_taught(fresh_chapter, db):
    a, b = _two_ideas(fresh_chapter, db)
    assert [m["name"] for m in ledger.missing_for(fresh_chapter["q2"])] == ["alpha rule", "beta rule"]
    ledger.mark(fresh_chapter["mod"], [a], "taught")
    assert ledger.missing_for(fresh_chapter["q1"]) == []
    assert [m["name"] for m in ledger.missing_for(fresh_chapter["q2"])] == ["beta rule"]
    ledger.mark(fresh_chapter["mod"], [b], "checked")
    assert ledger.missing_for(fresh_chapter["q2"]) == []


def test_bank_lines_put_ready_first_and_name_what_to_teach(fresh_chapter, db):
    a, _ = _two_ideas(fresh_chapter, db)
    ledger.mark(fresh_chapter["mod"], [a], "taught")
    bank = curriculum.questions_for(fresh_chapter["mod"], "Alpha", k=10)
    lines = ledger.bank_lines(fresh_chapter["mod"], bank)
    assert "READY" in lines[0] and f"id {fresh_chapter['q1']} " in lines[0]
    assert "LOCKED, needs" in lines[1] and "beta rule" in lines[1] and "options" in lines[1]


def test_untagged_question_is_flagged_not_ready(fresh_chapter):
    bank = curriculum.questions_for(fresh_chapter["mod"], "Alpha", k=10)
    assert all("UNCHECKED" in l for l in ledger.bank_lines(fresh_chapter["mod"], bank))


def test_untaught_helper(fresh_chapter, db):
    a, b = _two_ideas(fresh_chapter, db)
    ledger.mark(fresh_chapter["mod"], [a], "taught")
    assert ledger.untaught(fresh_chapter["mod"], [a, f"#{b}", "x"]) == ["beta rule"]
    assert ledger.untaught(fresh_chapter["mod"], None) == []


# ---------- build pipeline for a new chapter ----------
def test_full_build_for_a_new_chapter(fresh_chapter, fake_llm, db):
    mod = fresh_chapter["mod"]
    assert ledger.needs_build(mod)
    fake_llm.json = [
        {"concepts": [{"concept": "alpha", "ideas": [{"name": "Alpha rule", "statement": "$nC_r$ thing", "page": 1},
                                                     {"name": "Alpha again", "statement": "same as alpha", "page": 2}]},
                      {"concept": "Beta", "ideas": [{"name": "Beta rule", "statement": "b", "page": 3}]},
                      {"concept": "Not on the map", "ideas": [{"name": "ghost", "statement": "g"}]}]},
        lambda p: {"groups": [[_id(db, mod, "Alpha rule"), _id(db, mod, "Alpha again")]]},   # duplicates
        lambda p: {"needs": [{"id": fresh_chapter["q1"], "ideas": [_id(db, mod, "Alpha rule"), 424242]},
                             {"id": fresh_chapter["q2"], "ideas": [_id(db, mod, "Alpha rule"), _id(db, mod, "Beta rule")]},
                             {"id": 999999, "ideas": [1]}]},
    ]
    run(ledger.build_all(mod))
    ideas = ledger.all_ideas(mod)
    assert [i["name"] for i in ideas] == ["Alpha rule", "Beta rule"]          # duplicate merged, ghost dropped
    assert ideas[0]["statement"] == "${}^{n}C_r$ thing"                         # notation fixed on save
    assert [m["name"] for m in ledger.missing_for(fresh_chapter["q2"])] == ["Alpha rule", "Beta rule"]
    assert [m["name"] for m in ledger.missing_for(fresh_chapter["q1"])] == ["Alpha rule"]  # bogus id ignored
    assert not ledger.needs_build(mod)                                          # backfill done (no history)
    s = ledger.summary(mod)
    assert s["total"] == 2 and s["taught"] == 0 and set(s["concepts"]) == {"Alpha", "Beta"}


def _id(db, mod, name):
    r = db.execute("SELECT id FROM ideas WHERE doc_id=? AND name=?", (mod, name)).fetchone()
    return r[0] if r else -1


def test_backfill_reads_history(fresh_chapter, fake_llm, db):
    mod = fresh_chapter["mod"]
    a, b = _two_ideas(fresh_chapter, db)
    db.execute("INSERT INTO messages(doc_id,role,text,kind) VALUES(?,?,?,?)", (mod, "tutor", "Here is the alpha rule...", "turn"))
    db.commit()
    fake_llm.json = [{"taught": [a, b], "checked": [a]}]
    run(ledger.backfill(mod))
    st = {i["name"]: i["status"] for i in ledger.all_ideas(mod)}
    assert st == {"alpha rule": "checked", "beta rule": "taught"}


def test_map_rebuild_rebuilds_ledger_but_keeps_progress(fresh_chapter, fake_llm, db):
    mod = fresh_chapter["mod"]
    a, _ = _two_ideas(fresh_chapter, db)
    ledger.mark(mod, [a], "checked")
    for w in ("ideas", "needs", "backfill"):
        db.execute("INSERT OR REPLACE INTO built(doc_id,what,pages,ts) VALUES(?,?,1,0)", (mod, w))
    db.commit()
    assert not ledger.needs_build(mod)
    fake_llm.json = [{"concepts": [{"name": "Alpha", "page_from": 1, "page_to": 2}, {"name": "Gamma", "page_from": 3, "page_to": 4}]},
                     {"tags": []}]
    run(curriculum.build_map(mod))
    assert ledger.needs_build(mod)                         # stale ledger is rebuilt
    fake_llm.json = [{"concepts": [{"concept": "Alpha", "ideas": [{"name": "alpha rule", "statement": "a"}]},
                                   {"concept": "Gamma", "ideas": [{"name": "gamma rule", "statement": "g"}]}]},
                     {"groups": []}, {"needs": []}]
    run(ledger.build_all(mod))
    st = {i["name"]: i["status"] for i in ledger.all_ideas(mod)}
    assert st == {"alpha rule": "checked", "gamma rule": "todo"}   # progress survives the rebuild


def test_failed_model_call_leaves_existing_ledger_intact(fresh_chapter, fake_llm, db):
    mod = fresh_chapter["mod"]
    _two_ideas(fresh_chapter, db)
    fake_llm.json = []                                      # every call fails
    run(ledger.build_ideas(mod))
    assert len(ledger.all_ideas(mod)) == 2


def test_binomial_ledger_is_complete():
    s = ledger.summary(BINOMIAL)
    cmap = [c["name"] for c in curriculum.concept_map(BINOMIAL)]
    assert s["total"] >= len(cmap)
    assert set(s["concepts"]) <= set(cmap)
    tagged = ledger.db().execute("SELECT COUNT(DISTINCT qid) FROM qneeds n JOIN questions q ON q.id=n.qid "
                                 "WHERE q.chapter_doc=?", (BINOMIAL,)).fetchone()[0]
    total = ledger.db().execute("SELECT COUNT(*) FROM questions WHERE chapter_doc=?", (BINOMIAL,)).fetchone()[0]
    assert tagged >= 0.9 * total


def test_ids_parser():
    assert ledger._ids([5, "#6", " 7 ", "x8", None, True, {}]) == [5, 6, 7]
    assert ledger._ids(5) == [5] and ledger._ids("#9") == [9] and ledger._ids("12") == [12]
    assert ledger._ids("not a list") == [] and ledger._ids(None) == []
