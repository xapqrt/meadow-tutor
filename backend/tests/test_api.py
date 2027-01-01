"""Every HTTP endpoint the app uses, against the database copy, Gemini faked."""
import json

import pytest
from fastapi.testclient import TestClient

from conftest import BINOMIAL
from app import ledger, main


@pytest.fixture
def client(fake_llm):
    return TestClient(main.app)


COMPLEX = 1
GETS = ["/api/library", "/api/chapters", "/api/today", "/api/stats", "/api/settings", "/api/goal"]
PER_DOC = ["messages", "notebook", "covered", "sources", "map", "ledger", "mistakes", "progress"]


def test_global_pages_load(client):
    for u in GETS:
        r = client.get(u)
        assert r.status_code == 200, (u, r.text[:200])


@pytest.mark.parametrize("doc", [BINOMIAL, COMPLEX])
def test_chapter_pages_load(client, doc):
    for part in PER_DOC:
        r = client.get(f"/api/doc/{doc}/{part}")
        assert r.status_code == 200, (doc, part, r.text[:200])


def test_jobs_list(client):
    assert client.get(f"/api/jobs/{BINOMIAL}").status_code == 200


def test_ledger_payload_shape(client):
    d = client.get(f"/api/doc/{BINOMIAL}/ledger").json()
    assert d["total"] > 0 and 0 <= d["taught"] <= d["total"]
    first = next(iter(d["concepts"].values()))[0]
    assert set(first) >= {"id", "name", "statement", "status"}


def test_unknown_chapter_ledger_is_empty_not_an_error(client):
    d = client.get("/api/doc/987654/ledger").json()
    assert d == {"concepts": {}, "taught": 0, "total": 0}


def test_page_image(client):
    r = client.get(f"/api/doc/{BINOMIAL}/page/1/image")
    assert r.status_code == 200 and r.headers["content-type"] == "image/png"


def test_messages_have_timestamps_for_day_dividers(client):
    msgs = client.get(f"/api/doc/{BINOMIAL}/messages").json()
    assert msgs and all("ts" in m for m in msgs)


def test_teach_streams_and_saves(client, fake_llm):
    fake_llm.reply = "Hello there.\n\n```meta\n{\"move\":\"chat\"}\n```"
    with client.stream("POST", f"/api/teach/{BINOMIAL}", json={"message": "api test message", "images": []}) as r:
        events = [json.loads(l) for l in r.iter_lines() if l]
    assert events[-1]["t"] == "done" and any(e["t"] == "delta" for e in events)
    msgs = client.get(f"/api/doc/{BINOMIAL}/messages").json()
    assert msgs[-2]["text"] == "api test message" and msgs[-1]["text"].startswith("Hello there.")


def test_settings_round_trip(client):
    old = client.get("/api/settings").json()
    new = client.put("/api/settings", json={**old, "length": "detailed"}).json()
    assert new["length"] == "detailed"
    client.put("/api/settings", json=old)


def test_sheet_crud(client, db):
    sid = db.execute("INSERT INTO sheets(doc_id,title,markdown,kind) VALUES(?,?,?,?)", (BINOMIAL, "T", "# hi", "notes")).lastrowid
    db.commit()
    assert client.get(f"/api/sheet/{sid}").json()["title"] == "T"
    assert client.put(f"/api/sheet/{sid}", json={"title": "T2", "markdown": "# yo"}).status_code == 200
    assert client.get(f"/api/sheet/{sid}").json()["markdown"] == "# yo"
    assert client.delete(f"/api/sheet/{sid}").status_code == 200


def test_cached_animation_served_and_bad_names_refused(client):
    from app import animate
    vids = sorted(animate.OUT.glob("*.mp4"))
    assert vids, "expected prerendered concept animations"
    assert client.get(f"/api/anim/{vids[0].name}").status_code == 200
    for bad in ["../tutor.db", "x.mp4", "0123456789abcdef.mov"]:
        assert client.get(f"/api/anim/{bad}").status_code == 404


def test_cached_spec_renders_instantly(client, db):
    row = db.execute("SELECT spec FROM concept_media WHERE doc_id=? LIMIT 1", (BINOMIAL,)).fetchone()
    r = client.post("/api/animate", json=json.loads(row[0]))
    assert r.status_code == 200 and r.json()["url"].endswith(".mp4")


def test_sim_repair_strips_fences(client, fake_llm, monkeypatch):
    async def ask(prompt, **k):
        return "```html\n<canvas></canvas>\n```"
    monkeypatch.setattr(main.llm, "ask", ask)
    assert client.post("/api/sim/repair", json={"code": "<x>", "error": "blank"}).json()["code"] == "<canvas></canvas>"


def test_exam_create_and_submit(client):
    r = client.post("/api/exam", json={"doc_ids": [BINOMIAL], "n": 3, "minutes": 5})
    assert r.status_code == 200, r.text[:300]
    ex = r.json()
    qs = ex["questions"]
    assert len(qs) == 3
    res = client.post(f"/api/exam/{ex['id']}/submit", json={"answers": {str(qs[0]["id"]): "A"}, "times": {}})
    assert res.status_code == 200


def test_unknown_chapter_is_404_never_500(client):
    for part in PER_DOC:
        assert client.get(f"/api/doc/987654/{part}").status_code in (200, 404), part
    assert client.get("/api/doc/987654/map").status_code == 404
    assert client.get("/api/doc/987654/sources").status_code == 404
    assert client.post("/api/teach/987654", json={"message": "x", "images": []}).status_code == 404


def test_a_chapter_without_a_module_named_pdf_still_gets_one(db):
    """Regression: 'energy and momentum.pdf' was filed as 'other', so the new chapter never appeared."""
    import os
    from app import library, tutor
    ids = []
    for name, kind, pages in (("cts x.pdf", "cts", 30), ("energy and momentum.pdf", "other", 32), ("sol.pdf", "solution", 20)):
        ids.append(db.execute("INSERT INTO documents(sha,name,path,kind,subject,chapter,pages) VALUES(?,?,?,?,?,?,?)",
                              (os.urandom(8).hex(), name, "/x.pdf", kind, "Physics", "Test WPE", pages)).lastrowid)
    db.commit()
    assert library.ensure_module("Physics", "Test WPE") == ids[1]
    assert any(c["chapter"] == "Test WPE" for c in tutor.chapters())
    assert library.ensure_module("Physics", "Test WPE") is None  # already has one


def test_animation_without_template_name_is_inferred():
    """Regression: {"rows": 6, "highlight": [[4,2],[5,3]]} had no template and rendered the default nonsense scene."""
    from app.animate import infer_template
    assert infer_template({"rows": 6, "highlight": [[4, 2]]})["template"] == "pascal"
    assert infer_template({"lines": ["a"]})["template"] == "steps"
    assert infer_template({"n": 4, "r": 2})["template"] == "brackets"
    assert infer_template({"template": "graph", "rows": 3})["template"] == "graph"  # an explicit one is kept


def test_new_chapter_files_go_together_and_names_are_suggested(db):
    """Regression: 'ionic module.pdf' got no chapter while its CTS/solutions went to 'Equilibrium', so the chapter never showed."""
    import os
    from fastapi.testclient import TestClient
    from app.main import app
    from app import tutor
    c = TestClient(app)
    assert c.get("/api/guess", params={"names": "ionic module.pdf|ionic cts.pdf"}).json() == {"subject": "Chemistry", "chapter": "Ionic Equilibrium"}
    assert c.get("/api/guess", params={"names": "chemical bonding ionic bond.pdf"}).json()["chapter"] == "Chemical Bonding"
    assert c.get("/api/guess", params={"names": "equilibrium module.pdf"}).json()["chapter"] == "Chemical Equilibrium"
    ids = [db.execute("INSERT INTO documents(sha,name,path,kind,subject,chapter,pages) VALUES(?,?,?,?,?,?,?)",
                      (os.urandom(8).hex(), n, "/x.pdf", k, None, None, p)).lastrowid for n, k, p in (("m.pdf", "other", 40), ("c.pdf", "cts", 30))]
    db.commit()
    for i in ids:
        assert c.post(f"/api/doc/{i}/move", json={"chapter": "Test Ionic", "subject": "Chemistry"}).status_code == 200
    assert any(x["chapter"] == "Test Ionic" for x in tutor.chapters())  # the big unnamed PDF became its module
    assert c.post(f"/api/doc/{ids[0]}/move", json={"chapter": "  "}).status_code == 400


def test_mock_test_paper_and_submit(client):
    r = client.post("/api/sarvam/mock-test", json={})
    assert r.status_code == 200
    paper = r.json()
    assert paper["total_questions"] >= 3
    assert {s["subject"] for s in paper["sections"]} == {"physics", "chemistry", "maths"}
    # section label already names the subject; the question line must not repeat it
    for s in paper["sections"]:
        for q in s["questions"]:
            assert (" on %s:" % s["subject"]) not in str(q.get("question", ""))
    answers = {}
    for s in paper["sections"]:
        for q in s["questions"]:
            if "answer_index" in q:
                answers[q["id"]] = q["answer_index"]
    r2 = client.post("/api/sarvam/mock-test/submit",
                     json={"sections": paper["sections"], "answers": answers, "minutes": 45})
    assert r2.status_code == 200
    res = r2.json()
    assert res["max"] == paper["max_marks"]
    assert res["weakest_subject"] in {"physics", "chemistry", "maths"}
    assert res["score"] > 0


def test_mock_test_history(client):
    paper = client.post("/api/sarvam/mock-test", json={}).json()
    answers = {q["id"]: q["answer_index"] for s in paper["sections"] for q in s["questions"] if "answer_index" in q}
    client.post("/api/sarvam/mock-test/submit", json={"sections": paper["sections"], "answers": answers})
    h = client.get("/api/sarvam/mock-test/history")
    assert h.status_code == 200
    hist = h.json()
    assert hist["count"] >= 1
    assert hist["chronic_weakest"] in {"physics", "chemistry", "maths"}
    assert hist["trend"] in {"up", "down", "flat"}
    assert isinstance(hist.get("chronic_weakest_count"), int) and hist["chronic_weakest_count"] >= 1
    assert isinstance(hist["tests"][-1].get("date"), str) and hist["tests"][-1]["date"]


def test_mock_test_history_missed_ids(client):
    paper = client.post("/api/sarvam/mock-test", json={}).json()
    wrong = {q["id"]: (q["answer_index"] + 1) % 4 for s in paper["sections"] for q in s["questions"] if "answer_index" in q}
    client.post("/api/sarvam/mock-test/submit", json={"sections": paper["sections"], "answers": wrong})
    hist = client.get("/api/sarvam/mock-test/history").json()
    last = hist["tests"][-1]
    assert isinstance(last["missed_ids"], list) and len(last["missed_ids"]) >= 1
    m = last["missed"][0]
    assert m["id"] in last["missed_ids"]
    assert isinstance(m["subject"], str)


def test_mock_test_history_subject_accuracy(client):
    paper = client.post("/api/sarvam/mock-test", json={}).json()
    answers = {q["id"]: q["answer_index"] for s in paper["sections"] for q in s["questions"] if "answer_index" in q}
    client.post("/api/sarvam/mock-test/submit", json={"sections": paper["sections"], "answers": answers})
    hist = client.get("/api/sarvam/mock-test/history").json()
    acc = hist["subject_accuracy"]
    assert isinstance(acc, list) and len(acc) >= 1
    for row in acc:
        assert 0.0 <= row["pct"] <= 100.0
        assert row["total"] >= row["right"] >= 0
    # 1045 fire (card 115): every history row carries a per-mock subject_acc
    # snapshot derived from the stored detail rows, so the frontend can name
    # the biggest accuracy jump between consecutive mocks.
    for trow in hist["tests"]:
        assert isinstance(trow["subject_acc"], list)
        for s in trow["subject_acc"]:
            assert isinstance(s["subject"], str) and s["subject"]
            assert 0.0 <= s["pct"] <= 100.0


def test_mock_test_drill(client):
    paper = client.post("/api/sarvam/mock-test", json={}).json()
    answers = {q["id"]: q["answer_index"] for s in paper["sections"] for q in s["questions"] if "answer_index" in q}
    client.post("/api/sarvam/mock-test/submit", json={"sections": paper["sections"], "answers": answers})
    d = client.get("/api/sarvam/mock-test/drill")
    assert d.status_code == 200
    drill = d.json()
    assert drill["subject"] in {"physics", "chemistry", "maths"}
    assert len(drill["questions"]) >= 1
    assert "chronic weakest" in drill["reason"] or "no mock history" in drill["reason"]
    d2 = client.get("/api/sarvam/mock-test/drill", params={"subject": "maths"})
    assert d2.json()["subject"] == "maths"


def test_drill_submit_blank_scores_zero(client):
    r = client.post("/api/sarvam/mock-test/drill/submit",
                    json={"subject": "physics", "answers": {}})
    assert r.status_code == 200
    assert r.json()["score"] == 0


def test_mock_test_drill_submit_and_history(client):
    d = client.post("/api/sarvam/mock-test/drill/submit",
                    json={"subject": "physics", "answers": {}})
    assert d.status_code == 200
    res = d.json()
    assert res["name"] == "Drill: physics" and res["type"] == "drill"
    assert res["max"] > 0 and res["per_subject"]["physics"]["max"] == res["max"]
    dh = client.get("/api/sarvam/mock-test/drill/history").json()
    assert "Drill: physics" in [t["name"] for t in dh["tests"]]
    mh = client.get("/api/sarvam/mock-test/history").json()
    assert "Drill: physics" not in [t["name"] for t in mh["tests"]]
    paper = client.post("/api/sarvam/mock-test", json={}).json()
    answers = {q["id"]: q["answer_index"] for s in paper["sections"] for q in s["questions"] if "answer_index" in q}
    client.post("/api/sarvam/mock-test/submit", json={"sections": paper["sections"], "answers": answers})
    mh2 = client.get("/api/sarvam/mock-test/history").json()
    assert mh2["count"] >= 1 and mh2["chronic_weakest"] in {"physics", "chemistry", "maths"}

def test_covered_due_counts_only_this_doc(client):
    """The desk header's due count is doc-scoped: a stale review row on another
    chapter must not inflate this chapter's 'Ideas due for review' (the covered
    endpoint returned the global count, disagreeing with the chapter badge)."""
    import time as _t
    from app import review as _review

    con = _review.db()
    now = _t.time()
    before = client.get("/api/doc/1/covered").json()["due"]
    con.execute("INSERT INTO reviews(doc_id,concept,prompt,due,card) VALUES(1,'Physics','covered-scope-a',?,NULL)", (now - 60,))
    con.execute("INSERT INTO reviews(doc_id,concept,prompt,due,card) VALUES(3,'Physics','covered-scope-b',?,NULL)", (now - 60,))
    con.commit()
    after = client.get("/api/doc/1/covered").json()["due"]
    assert after == before + 1
