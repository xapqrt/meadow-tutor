"""Routes over the Sarvam feature layer: mock provider, zero keys, no network."""
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # backend/

from app import main  # noqa: E402
from app import sarvam  # noqa: E402
from app import sarvam_routes  # noqa: E402


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.delenv(sarvam.KEY_ENV, raising=False)
    monkeypatch.setenv("SARVAM_STORE_DIR", str(tmp_path))
    return TestClient(main.app)


def test_product_map(client):
    r = client.get("/api/sarvam/product-map")
    assert r.status_code == 200
    assert isinstance(r.json()["products"], dict) and r.json()["products"]


def test_eli5(client):
    r = client.post("/api/sarvam/eli5", json={"topic": "gravity"})
    assert r.status_code == 200
    assert "Mock ELI5" in r.json()["text"]


def test_ladder(client):
    r = client.post("/api/sarvam/ladder", json={"topic": "gravity"})
    assert r.status_code == 200
    assert set(r.json()["ladder"]) == {"eli5", "eli15", "jee"}


def test_doubt(client):
    r = client.post("/api/sarvam/doubt", json={"question": "why is the sky blue"})
    assert r.status_code == 200
    assert r.json()["steps"]


def test_question_bank(client):
    r = client.post("/api/sarvam/question-bank", json={"topic": "kinematics", "n": 5})
    assert r.status_code == 200
    assert isinstance(r.json()["questions"], list)


def test_grade(client):
    r = client.post("/api/sarvam/grade", json={"question": "q", "student_answer": "a"})
    assert r.status_code == 200
    assert "marks" in r.json()


def test_exam_scores_and_stores(client):
    qs = [{"id": "q1", "options": ["a", "b"], "answer_index": 0},
          {"id": "q2", "options": ["a", "b"], "answer_index": 1}]
    r = client.post("/api/sarvam/exam", json={"questions": qs, "answers": {"q1": 0, "q2": 0}})
    assert r.status_code == 200
    body = r.json()
    assert body["score"] == 1 and body["of"] == 2
    assert [d["right"] for d in body["detail"]] == [True, False]


def test_exam_empty_400(client):
    r = client.post("/api/sarvam/exam", json={"questions": [], "answers": {}})
    assert r.status_code == 400


def test_countdown_get_readonly(client):
    r = client.get("/api/sarvam/countdown")
    j0 = r.json()
    assert r.status_code == 200 and j0["exam"] == "JEE" and j0["days_left"] >= 140
    assert client.post("/api/sarvam/countdown", json={"target_date": "2027-05-23"}).status_code == 200
    j = client.get("/api/sarvam/countdown").json()
    assert j["exam"] == "JEE" and j["days_left"] >= 140


def test_countdown_hours_when_today(client):
    from datetime import datetime, timedelta, timezone
    t = (datetime.now(timezone.utc) + timedelta(hours=5)).isoformat()
    r = client.post("/api/sarvam/countdown", json={"target_date": t})
    assert r.status_code == 200 and r.json()["days_left"] == 0
    j = client.get("/api/sarvam/countdown").json()
    assert j["days_left"] == 0 and 4 <= j["hours_left"] <= 6


def test_countdown_and_bad_date(client):
    r = client.post("/api/sarvam/countdown", json={"target_date": "2027-05-23"})
    assert r.status_code == 200 and r.json()["days_left"] > 0
    r = client.post("/api/sarvam/countdown", json={"target_date": "not-a-date"})
    assert r.status_code == 400


def test_mistake_feeds_heatmap(client):
    r = client.post("/api/sarvam/mistakes", json={"topic": "thermo", "question": "q",
                                                  "my_answer": "a", "correct_answer": "b"})
    assert r.status_code == 200 and r.json()["count"] == 1
    r = client.get("/api/sarvam/heatmap")
    assert r.status_code == 200 and "thermo" in r.json()


def test_heatmap_never_crashes(client):
    r = client.get("/api/sarvam/heatmap")
    assert r.status_code == 200 and isinstance(r.json(), dict)


def test_card_then_daily_audio(client):
    r = client.post("/api/sarvam/cards", json={"topic": "t", "question": "q", "answer": "a"})
    assert r.status_code == 200 and "::" in r.json()["key"]
    r = client.get("/api/sarvam/daily-audio")
    assert r.status_code == 200 and r.json()["lines"]
    assert r.json()["audio"]["audio_base64"]


def test_review_ratings(client):
    key = client.post("/api/sarvam/cards", json={"topic": "t", "question": "q", "answer": "a"}).json()["key"]
    r = client.post("/api/sarvam/review", json={"key": key, "rating": "good"})
    assert r.status_code == 200
    r = client.post("/api/sarvam/review", json={"key": key, "rating": "bogus"})
    assert r.status_code == 400


def test_flashcards(client):
    client.post("/api/sarvam/cards", json={"topic": "t", "question": "q", "answer": "a"})
    r = client.get("/api/sarvam/audio-flashcards")
    assert r.status_code == 200 and len(r.json()["flashcards"]) == 1


def test_notes_quiz(client):
    r = client.post("/api/sarvam/notes-quiz", content=b"fake-png-bytes")
    assert r.status_code == 200
    assert "notes_text" in r.json() and r.json()["quiz"]


def test_notes_quiz_empty_400(client):
    r = client.post("/api/sarvam/notes-quiz", content=b"")
    assert r.status_code == 400


def test_cheat_sheet_and_panic_and_teach_back(client):
    r = client.post("/api/sarvam/cheat-sheet", json={"topic": "t", "notes_text": "n"})
    assert r.status_code == 200 and r.json()["sections"]
    r = client.post("/api/sarvam/panic", json={"minutes": 10})
    assert r.status_code == 200 and r.json()["steps"]
    r = client.post("/api/sarvam/teach-back", json={"topic": "t", "transcript_or_text": "tt"})
    assert r.status_code == 200 and r.json()["grade"]


def test_voice_revision(client):
    r = client.post("/api/sarvam/voice-revision", content=b"fake-audio-bytes")
    assert r.status_code == 200
    body = r.json()
    assert "heard" in body and "card" in body and "verdict" in body and "spoken" in body


def test_voice_revision_empty_400(client):
    r = client.post("/api/sarvam/voice-revision", content=b"")
    assert r.status_code == 400


def test_video_lesson(client):
    r = client.get("/api/sarvam/video-lesson", params={"topic": "thermodynamics"})
    assert r.status_code == 200
    d = r.json()
    assert d["topic"] == "thermodynamics"
    assert len(d["beats"]) == 5
    assert all(b["chapter"] and b["script"] for b in d["beats"])

def test_store_follows_jee_db(tmp_path, monkeypatch):
    monkeypatch.delenv("SARVAM_STORE_DIR", raising=False)
    db = tmp_path / "copy.db"
    monkeypatch.setenv("JEE_DB", str(db))
    store = sarvam_routes._store("sarvam_mistakes.json")
    assert store.path == db.resolve().parent / "sarvam_stores" / "sarvam_mistakes.json"


def test_store_default_repo_data(tmp_path, monkeypatch):
    monkeypatch.delenv("SARVAM_STORE_DIR", raising=False)
    monkeypatch.delenv("JEE_DB", raising=False)
    store = sarvam_routes._store("x.json")
    assert store.path.name == "x.json"
    assert store.path.parent.name == "data"


def test_review_stats(client):
    r = client.get("/api/sarvam/review/stats")
    assert r.status_code == 200
    body = r.json()
    for field in ("total", "due", "learned", "fresh", "reviews", "again_rate"):
        assert field in body
    assert body["learned"] <= body["total"]
    client.post("/api/sarvam/cards", json={"topic": "Optics", "question": "law of reflection?", "answer": "angle in = angle out"})
    body2 = client.get("/api/sarvam/review/stats").json()
    assert body2["total"] == body["total"] + 1
    assert body2["due"] == body2["total"]
    assert body2["reviews"] == 0


def test_study_streak(client):
    r = client.get("/api/sarvam/streak")
    assert r.status_code == 200
    body = r.json()
    for field in ("current", "best", "active_days", "last_active", "today_active"):
        assert field in body
    assert body["active_days"] == 0 and body["last_active"] is None
    client.post("/api/sarvam/cards", json={"topic": "Optics", "question": "refraction?", "answer": "bends at the boundary"})
    client.post("/api/sarvam/review", json={"key": "Optics::refraction?", "rating": "good"})
    body2 = client.get("/api/sarvam/streak").json()
    assert body2["today_active"] is True
    assert body2["current"] >= 1
    assert body2["active_days"] >= 1
    assert body2["best"] >= body2["current"]


def test_due_forecast(client):
    r = client.get("/api/sarvam/dueforecast")
    assert r.status_code == 200
    body = r.json()
    assert len(body["days"]) == 7 and len(body["counts"]) == 7
    assert sum(body["counts"]) == 0 and body["total"] == 0
    client.post("/api/sarvam/cards", json={"topic": "Optics", "question": "snell law?", "answer": "n1 sin t1 = n2 sin t2"})
    body2 = client.get("/api/sarvam/dueforecast").json()
    assert body2["counts"][0] >= 1  # a fresh card is due now, folds into day 0
    assert body2["total"] == sum(body2["counts"])
    assert body2["days"][0] < body2["days"][-1]


def test_mistakes_to_deck(client):
    r = client.post("/api/sarvam/mistakes/convert", json={"topic": "Optics", "question": "snell law dup?", "correct_answer": ""})
    assert r.status_code == 400  # correct_answer is required
    r = client.post("/api/sarvam/mistakes", json={"topic": "Thermo", "question": "carnot efficiency?", "my_answer": "1", "correct_answer": "1 - Tc/Th"})
    assert r.status_code == 200
    r = client.get("/api/sarvam/mistakes/recent")
    assert r.status_code == 200
    items = r.json()["items"]
    assert items and items[0]["topic"] == "Thermo"
    before = client.get("/api/sarvam/review/stats").json()["total"]
    r = client.post("/api/sarvam/mistakes/convert", json={"topic": "Thermo", "question": "carnot efficiency?", "correct_answer": "1 - Tc/Th"})
    assert r.status_code == 200 and r.json()["added"] is True
    assert client.get("/api/sarvam/review/stats").json()["total"] == before + 1
    r = client.post("/api/sarvam/mistakes/convert", json={"topic": "Thermo", "question": "carnot efficiency?", "correct_answer": "1 - Tc/Th"})
    assert r.json()["added"] is False  # duplicate-safe on the card key
    assert client.get("/api/sarvam/review/stats").json()["total"] == before + 1


def test_topic_accuracy(client):
    r = client.get("/api/sarvam/topicaccuracy")
    assert r.status_code == 200
    base = r.json()
    srs = sarvam_routes._srs()
    key = srs.add("Optics", "acc probe?", "42")
    srs.schedule(key, "again")
    srs.schedule(key, "good")
    r = client.get("/api/sarvam/topicaccuracy")
    j = r.json()
    row = next(t for t in j["topics"] if t["topic"] == "Optics")
    assert row["reviews"] >= 2 and row["recalled"] >= 1
    assert row["accuracy"] == round(100 * row["recalled"] / row["reviews"])
    assert j["reviews"] == sum(t["reviews"] for t in j["topics"])
    order = [t["accuracy"] for t in j["topics"]]
    assert order == sorted(order)  # weakest first


def test_trouble_cards(client):
    r = client.get("/api/sarvam/trouble")
    assert r.status_code == 200
    base = r.json()
    srs = sarvam_routes._srs()
    k1 = srs.add("Kinematics", "trouble probe one?", "a")
    k2 = srs.add("Optics", "trouble probe two?", "b")
    srs.schedule(k1, "again"); srs.schedule(k1, "again"); srs.schedule(k1, "good")
    srs.schedule(k2, "again"); srs.schedule(k2, "good")
    j = client.get("/api/sarvam/trouble").json()
    by_key = {c["key"]: c for c in j["cards"]}
    assert by_key[k1]["lapses"] == 2 and by_key[k1]["reviews"] >= 3
    assert by_key[k2]["lapses"] == 1
    order = [c["lapses"] for c in j["cards"]]
    assert order == sorted(order, reverse=True)  # worst first
    assert j["lapses"] >= sum(c["lapses"] for c in j["cards"])
    for c in j["cards"]:
        assert c["lapses"] >= 1 and c["reviews"] >= c["lapses"]


def test_retention_trend(client):
    r = client.get("/api/sarvam/retention")
    assert r.status_code == 200
    base = r.json()
    assert len(base["days"]) == 7
    srs = sarvam_routes._srs()
    k = srs.add("Kinematics", "retention probe?", "a")
    srs.schedule(k, "good"); srs.schedule(k, "again")
    j = client.get("/api/sarvam/retention").json()
    assert len(j["days"]) == 7
    today = j["days"][-1]
    assert today["reviews"] >= 2 and today["recalled"] >= 1
    assert today["accuracy"] == round(100 * today["recalled"] / today["reviews"])
    assert j["days"][0]["reviews"] >= 0
    assert j["reviews"] >= sum(d["reviews"] for d in j["days"]) - 2  # earlier fires may add
    assert [d["date"] for d in j["days"]] == sorted(d["date"] for d in j["days"])


def test_drill_queue(client):
    srs = sarvam_routes._srs()
    a = srs.add("Optics", "drill q1?", "a1")
    b = srs.add("Optics", "drill q2?", "a2")
    c = srs.add("Thermo", "drill q3?", "a3")
    srs.schedule(a, "good"); srs.schedule(a, "again")
    srs.schedule(c, "good")
    j = client.get("/api/sarvam/drill").json()
    assert j["topic"] == "Optics"          # 1 of 2 recalled beats Thermo 1 of 1
    ids = [x["id"] for x in j["cards"]]
    assert ids[0] == a                     # the lapsed card first
    assert j["cards"][0]["answer"] == "a1"
    assert j["total"] >= 2
    j2 = client.get("/api/sarvam/drill", params={"topic": "Thermo"}).json()
    assert j2["topic"] == "Thermo" and [x["id"] for x in j2["cards"]] == [c]
    assert client.get("/api/sarvam/drill", params={"topic": "Nope"}).json()["cards"] == []


def test_drill_cram_overdue_first(client):
    srs = sarvam_routes._srs()
    a = srs.add("Optics", "cram q1?", "a1")
    b = srs.add("Optics", "cram q2?", "a2")
    srs.schedule(b, "again"); srs.schedule(b, "again"); srs.schedule(b, "good")  # 2 lapses, due tomorrow
    srs.schedule(a, "again")                                                     # 1 lapse, overdue
    plain = client.get("/api/sarvam/drill", params={"topic": "Optics"}).json()
    assert plain.get("cram") is None
    assert [x["id"] for x in plain["cards"]] == [b, a]   # lapses-first wins outside cram
    client.post("/api/sarvam/countdown", json={"target_date": "2027-01-03"})     # exam inside 7 days
    cram = client.get("/api/sarvam/drill", params={"topic": "Optics"}).json()
    assert cram.get("cram") is True
    assert [x["id"] for x in cram["cards"]] == [a, b]    # overdue first


def test_mastery_mix(client):
    srs = sarvam_routes._srs()
    a = srs.add("Optics", "mastery q1?", "a1")
    b = srs.add("Optics", "mastery q2?", "a2")
    j = client.get("/api/sarvam/mastery").json()
    st = j["stages"]
    assert set(st) == {"new", "learning", "young", "mature"}
    assert j["total"] == len(srs.all_cards())
    assert sum(st.values()) == j["total"]
    before_new = st["new"]
    srs.schedule(a, "good"); srs.schedule(a, "good")
    j2 = client.get("/api/sarvam/mastery").json()
    assert j2["stages"]["new"] == before_new - 1   # graded card left the new bucket
    assert sum(j2["stages"].values()) == j2["total"]


def test_next_up(client):
    srs = sarvam_routes._srs()
    a = srs.add("Optics", "nextup q1?", "a1")
    b = srs.add("Optics", "nextup q2?", "a2")
    srs.schedule(a, "good")
    j = client.get("/api/sarvam/nextup").json()
    ids = [x["id"] for x in j["cards"]]
    assert a in ids and b in ids           # both cards have a due slot
    assert all(x["due"] for x in j["cards"])
    assert all(isinstance(x["overdue"], bool) for x in j["cards"])
    assert j["total"] == len(srs.all_cards())
    j2 = client.get("/api/sarvam/nextup", params={"limit": 1}).json()
    assert len(j2["cards"]) == 1 and j2["total"] == j["total"]
    assert client.get("/api/sarvam/nextup", params={"limit": 0}).json()["cards"]  # clamped to 1


def test_revision_plan(client):
    srs = sarvam_routes._srs()
    a = srs.add("LB Zone A", "plan q1?", "a1")
    b = srs.add("LB Zone A", "plan q2?", "a2")
    srs.add("LB Zone B", "plan q3?", "a3")
    j = client.get("/api/sarvam/revision-plan").json()
    assert j["total"] == 45
    assert sum(x["minutes"] for x in j["allocations"]) == j["total"]
    by_topic = {x["topic"]: x["minutes"] for x in j["allocations"]}
    if "LB Zone B" in by_topic:
        assert by_topic["LB Zone A"] >= by_topic["LB Zone B"]  # weaker topic gets >= share
    j2 = client.get("/api/sarvam/revision-plan", params={"minutes": 20}).json()
    assert j2["total"] == 20 and sum(x["minutes"] for x in j2["allocations"]) == 20
    assert all(x["exam_days"] >= 1 for x in j2["allocations"])


def test_quiz_mix(client):
    srs = sarvam_routes._srs()
    srs.add("QM Zone A", "mix q1?", "a1")
    srs.add("QM Zone A", "mix q2?", "a2")
    srs.add("QM Zone B", "mix q3?", "a3")
    j = client.get("/api/sarvam/quiz-mix").json()
    assert j["total"] == len(j["questions"]) and len(j["questions"]) > 0
    assert sum(j["by_topic"].values()) >= j["total"]          # allocation covers the mix
    assert all(q.get("topic") for q in j["questions"])
    j2 = client.get("/api/sarvam/quiz-mix", params={"n": 5}).json()
    assert len(j2["questions"]) <= 5
    assert client.get("/api/sarvam/quiz-mix", params={"n": 0}).json()["total"] >= 1  # clamped to 1

# --- mistake replay (Dec 27): newest lapse first, keyless ---------------------------

def test_mistake_replay_newest_lapse_first():
    import time
    from app import sarvam_features as sf
    st = sf.Store("/tmp/mr_a_%d.json" % int(time.time() * 1000000))
    srs = sf.SRS(st)
    k1 = srs.add("Optics", "Snell law?", "n1 sin i = n2 sin r")
    k2 = srs.add("Thermodynamics", "First law?", "dU = Q - W")
    k3 = srs.add("Kinematics", "v = u + at?", "v final = v0 + a t")
    srs.schedule(k2, "good")
    srs.schedule(k1, "again")
    srs.schedule(k2, "again")
    out = sf.mistake_replay(srs)
    assert out["total"] == 2
    keys = [r["key"] for r in out["cards"]]
    assert set(keys) == {k1, k2} and k3 not in keys
    lapsed = [r["lapsed_at"] for r in out["cards"]]
    assert lapsed == sorted(lapsed, reverse=True)
    assert out["last_lapse"] == lapsed[0]
    for r in out["cards"]:
        assert r["answer"] and r["lapses"] >= 1 and r["reviews"] >= 1


def test_mistake_replay_empty_and_limit():
    import time
    from app import sarvam_features as sf
    st = sf.Store("/tmp/mr_b_%d.json" % int(time.time() * 1000000))
    srs = sf.SRS(st)
    k = srs.add("Optics", "Mirror formula?", "1/v + 1/u = 1/f")
    srs.schedule(k, "good")
    assert sf.mistake_replay(srs) == {"cards": [], "total": 0, "last_lapse": None}
    k2 = srs.add("Waves", "Wave equation?", "y = A sin(kx - wt)")
    k3 = srs.add("Kinematics", "Third equation?", "v2 = u2 + 2as")
    srs.schedule(k2, "again")
    srs.schedule(k3, "again")
    out = sf.mistake_replay(srs, limit=1)
    assert out["total"] == 2 and len(out["cards"]) == 1


def test_mistake_replay_route_shape():
    from app.sarvam_routes import mistake_replay_route
    body = mistake_replay_route()
    assert isinstance(body, dict) and isinstance(body.get("cards"), list)
    assert body["total"] >= len(body["cards"])

# --- run rate card (Dec 27): required pace vs last week, keyless ---------------------

def test_run_rate_card_math():
    import time
    import app.sarvam_features as sf
    st = sf.Store("/tmp/rr_a_%d.json" % int(time.time() * 1000000))
    srs = sf.SRS(st)
    for i in range(5):
        srs.add("Optics", "Q%d?" % i, "A%d" % i)
    keys = list(srs.all_cards().keys())
    srs.schedule(keys[0], "good")
    srs.schedule(keys[1], "good")
    out = sf.run_rate_card(srs, exam_store=None, target_cards=100)
    assert out["cards_seen"] == 5
    assert out["cards_last_week"] == 2
    assert out["current_daily"] == 0.3
    assert out["exam_days"] == 30
    assert out["verdict"] == "behind"
    assert out["required_daily"] == 4
    assert out["shortfall"] == 111
    assert out["target_cards"] == 100


def test_run_rate_card_on_track_and_route():
    import time
    import app.sarvam_features as sf
    st = sf.Store("/tmp/rr_b_%d.json" % int(time.time() * 1000000))
    srs = sf.SRS(st)
    srs.add("Optics", "Q?", "A")
    out = sf.run_rate_card(srs, exam_store=None, target_cards=1)
    assert out["verdict"] == "on track"
    assert out["required_daily"] == 0 and out["shortfall"] == 0
    from app.sarvam_routes import run_rate_route
    body = run_rate_route(target=50)
    assert isinstance(body, dict) and body["verdict"] in ("on track", "behind")
    assert body["target_cards"] == 50 and body["cards_seen"] >= 0



def test_weekly_digest(client):
    r = client.get("/api/sarvam/weeklydigest")
    assert r.status_code == 200
    body = r.json()
    assert len(body["week_start"]) == 10 and len(body["week_end"]) == 10
    assert body["this_week"]["reviews"] == 0
    assert body["delta_accuracy"] is None
    assert body["weakest"] is None
    client.post("/api/sarvam/cards", json={"topic": "Optics", "question": "snell?", "answer": "n1 sin t1 = n2 sin t2"})
    client.post("/api/sarvam/review", json={"key": "Optics::snell?", "rating": "good"})
    body2 = client.get("/api/sarvam/weeklydigest").json()
    ret = client.get("/api/sarvam/retention").json()
    assert body2["this_week"]["reviews"] == ret["reviews"] == 1
    assert body2["this_week"]["accuracy"] == 100
    assert body2["delta_accuracy"] is None  # prev week empty, no fake delta
    assert body2["streak"]["current"] >= 1
    assert body2["weakest"]["topic"] == "Optics"



def test_mistake_types(client):
    r = client.get("/api/sarvam/mistake-types")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 0 and body["biggest"] is None
    client.post("/api/sarvam/mistakes", json={"topic": "Algebra", "question": "q1?", "my_answer": "", "correct_answer": "4"})
    client.post("/api/sarvam/mistakes", json={"topic": "Algebra", "question": "q2?", "my_answer": "-12", "correct_answer": "12"})
    client.post("/api/sarvam/mistakes", json={"topic": "Optics", "question": "q3?", "my_answer": "1234", "correct_answer": "1243"})
    client.post("/api/sarvam/mistakes", json={"topic": "Optics", "question": "q4?", "my_answer": "48", "correct_answer": "24"})
    body2 = client.get("/api/sarvam/mistake-types").json()
    assert body2["total"] == 4
    assert body2["buckets"] == {"blank": 1, "sign": 1, "slip": 1, "concept": 1}
    assert body2["biggest"] in ("blank", "sign", "slip", "concept")
    assert sum(body2["buckets"].values()) == body2["total"]
    kinds = {row["kind"] for row in body2["rows"]}
    assert kinds == {"blank", "sign", "slip", "concept"}


def test_study_plan(client):
    r = client.get("/api/sarvam/plan")
    assert r.status_code == 200
    body = r.json()
    for field in ("days", "due", "catchup", "total", "required_daily", "current_daily", "verdict", "shortfall", "note"):
        assert field in body
    assert len(body["days"]) == 7
    assert sum(body["catchup"]) == body["shortfall"]
    for i in range(7):
        assert body["total"][i] == body["due"][i] + body["catchup"][i]
    client.post("/api/sarvam/cards", json={"topic": "Optics", "question": "lens?", "answer": "converges"})
    body2 = client.get("/api/sarvam/plan").json()
    assert body2["due"][0] >= 1
    assert sum(body2["catchup"]) == body2["shortfall"]


def test_session_start(client):
    r = client.get("/api/sarvam/starthere")
    assert r.status_code == 200
    body = r.json()
    for field in ("due_now", "streak_current", "streak_best", "today_active", "last_active", "retention_recent", "reviews_recent", "weakest", "weakest_accuracy", "first_action", "note"):
        assert field in body
    assert body["due_now"] == 0
    assert body["first_action"] == "Add a card to grow the deck"
    assert body["retention_recent"] is None
    client.post("/api/sarvam/cards", json={"topic": "Optics", "question": "mirror eq?", "answer": "focal"})
    body2 = client.get("/api/sarvam/starthere").json()
    assert body2["due_now"] >= 1
    assert body2["first_action"].startswith("Clear")


def test_readiness(client):
    r = client.get("/api/sarvam/readiness")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 0
    assert body["readiness_pct"] == 0
    assert body["level"] == "Just started"
    client.post("/api/sarvam/cards", json={"topic": "Optics", "question": "mirror?", "answer": "focal"})
    client.post("/api/sarvam/cards", json={"topic": "Thermo", "question": "carnot?", "answer": "eta"})
    body = client.get("/api/sarvam/readiness").json()
    assert body["total"] == 2
    assert body["fledgling"] == 2
    client.post("/api/sarvam/review", json={"key": "Optics::mirror?", "rating": "good"})
    body = client.get("/api/sarvam/readiness").json()
    assert body["settling"] == 1
    assert body["fledgling"] == 1
    assert body["avg_interval"] > 0


def test_deck_due_counts_only_this_topic(client):
    other = "Thermodynamics"
    for i in range(4):
        assert client.post("/api/sarvam/cards",
                           json={"topic": other, "question": "q%d" % i, "answer": "a%d" % i},
                       ).status_code == 200
    r = client.post("/api/sarvam/deck-build", json={"topic": "Optics", "count": 3})
    assert r.status_code == 200
    body = r.json()
    assert body["added"] >= 1
    assert body["due"] == body["added"], "deck due must be scoped to the deck own topic, not the store"

def test_deck_export(client):
    r = client.get("/api/sarvam/exportinfo")
    assert r.status_code == 200
    body = r.json()
    assert body["version"] == 1
    assert body["total"] == 0
    assert body["bytes"] > 0
    r = client.get("/api/sarvam/export")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/json")
    assert "attachment" in r.headers.get("content-disposition", "")
    import json as _json
    parsed = _json.loads(r.content.decode("utf-8"))
    assert isinstance(parsed, dict)
    before = client.get("/api/sarvam/exportinfo").json()["total"]
    client.post("/api/sarvam/cards", json={"topic": "Optics", "question": "lens?", "answer": "1/f"})
    body = client.get("/api/sarvam/exportinfo").json()
    assert body["total"] == before + 1
    assert body["topics"] == 1
    blob = client.get("/api/sarvam/export").content.decode("utf-8")
    assert "lens?" in blob
    # export must not mutate the store
    assert client.get("/api/sarvam/exportinfo").json()["total"] == before + 1


def test_grade_mix(client):
    r = client.get("/api/sarvam/grademix")
    assert r.status_code == 200
    body = r.json()
    assert body["reviews"] == 0
    assert body["counts"] == {"again": 0, "hard": 0, "good": 0, "easy": 0}
    assert body["again_rate"] == 0
    client.post("/api/sarvam/cards", json={"topic": "Optics", "question": "lens?", "answer": "1/f"})
    key = "Optics::lens?"
    client.post("/api/sarvam/review", json={"key": key, "rating": "again"})
    client.post("/api/sarvam/review", json={"key": key, "rating": "good"})
    body = client.get("/api/sarvam/grademix").json()
    assert body["counts"]["again"] == 1
    assert body["counts"]["good"] == 1
    assert body["reviews"] == 2
    assert body["counts"]["again"] + body["counts"]["hard"] + body["counts"]["good"] + body["counts"]["easy"] == body["reviews"]
    assert body["again_rate"] == 50


def test_deck_import(client):
    payload = {"version": 1, "cards": {
        "Optics::lens?": {"topic": "Optics", "question": "lens?", "answer": "1/f",
                          "ease": 2.5, "interval_days": 0, "reps": 1, "due": "2026-12-27T10:00:00+00:00",
                          "history": [{"rating": "good", "at": "2026-12-26T10:00:00+00:00"},
                                      {"rating": "bogus", "at": "2026-12-26T11:00:00+00:00"}]},
    }}
    r = client.post("/api/sarvam/import", json=payload)
    assert r.status_code == 200
    body = r.json()
    assert body["added"] == 1 and body["skipped"] == 0
    # bogus history entry dropped, good one kept
    assert client.get("/api/sarvam/export").json()["cards"]["Optics::lens?"]["history"] == [
        {"rating": "good", "at": "2026-12-26T10:00:00+00:00"}]
    # merge is idempotent: re-import adds nothing, skips the existing key
    body = client.post("/api/sarvam/import", json=payload).json()
    assert body["added"] == 0 and body["skipped"] == 1
    # the shipped export dumps the raw store (cards object, no version wrapper):
    # that shape imports as a no-op merge
    raw = client.get("/api/sarvam/export").json()
    assert set(raw) == {"cards"}
    body = client.post("/api/sarvam/import", json=raw).json()
    assert body["added"] == 0
    assert body["skipped"] == body["total"]
    # an unknown version is rejected outright
    assert client.post("/api/sarvam/import", json={"version": 2, "cards": {}}).status_code == 400
    # malformed payloads are rejected whole
    for bad in ({"version": 2, "cards": {}}, {"version": 1, "cards": {"k": "x"}},
                {"version": 1, "cards": {"k": {"topic": "T", "question": "q"}}}):
        assert client.post("/api/sarvam/import", json=bad).status_code == 400, bad
    # a non-object JSON body is rejected by FastAPI validation before the route
    assert client.post("/api/sarvam/import", json="nope").status_code in (400, 422)


def test_deck_browse(client):
    for topic, question in (("Optics", "lens?"), ("Optics", "snell?"), ("Thermo", "carnot?")):
        client.post("/api/sarvam/cards", json={"topic": topic, "question": question, "answer": "a"})
    body = client.get("/api/sarvam/deckcards").json()
    assert body["total"] >= 3
    assert all("answer" not in r for r in body["cards"])
    assert all(isinstance(r.get("note"), str) for r in body["cards"])
    assert set(body["topics"]) >= {"Optics", "Thermo"}
    optics = client.get("/api/sarvam/deckcards", params={"topic": "Optics"}).json()
    assert optics["total"] == 2 and all(r["topic"] == "Optics" for r in optics["cards"])
    hit = client.get("/api/sarvam/deckcards", params={"q": "lens"}).json()
    assert hit["total"] == 1 and hit["cards"][0]["question"] == "lens?"
    client.post("/api/sarvam/review", json={"key": "Optics::lens?", "rating": "again"})
    row = client.get("/api/sarvam/deckcards", params={"q": "lens"}).json()["cards"][0]
    # again = a lapse; schedule() keeps a lapsed card in relearn, so reps stays 0
    assert row["lapses"] == 1 and row["reps"] == 0


def test_card_history(client):
    client.post("/api/sarvam/cards", json={"topic": "Optics", "question": "prism?", "answer": "dispersion"})
    key = "Optics::prism?"
    miss = client.get("/api/sarvam/card-history", params={"key": "Optics::nope"})
    assert miss.status_code == 404
    empty = client.get("/api/sarvam/card-history", params={})
    assert empty.status_code == 400
    body = client.get("/api/sarvam/card-history", params={"key": key}).json()
    assert body["question"] == "prism?" and "answer" not in body
    assert body["entries"] == [] and body["total"] == 0
    client.post("/api/sarvam/review", json={"key": key, "rating": "good"})
    client.post("/api/sarvam/review", json={"key": key, "rating": "again"})
    body = client.get("/api/sarvam/card-history", params={"key": key}).json()
    assert body["total"] == 2
    assert [e["rating"] for e in body["entries"]] == ["good", "again"]
    assert body["entries"][0]["at"] <= body["entries"][1]["at"]
    assert body["lapses"] == 1


def test_topic_mastery(client):
    body = client.get("/api/sarvam/topic-mastery").json()
    before = {r["topic"]: r for r in body["topics"]}
    client.post("/api/sarvam/cards", json={"topic": "Waves", "question": "beat freq?", "answer": "diff"})
    client.post("/api/sarvam/cards", json={"topic": "Waves", "question": "standing?", "answer": "nodes"})
    client.post("/api/sarvam/review", json={"key": "Waves::beat freq?", "rating": "good"})
    client.post("/api/sarvam/review", json={"key": "Waves::beat freq?", "rating": "again"})
    client.post("/api/sarvam/cards", json={"topic": "Heat", "question": "zeroth law?", "answer": "equilibrium"})
    body = client.get("/api/sarvam/topic-mastery").json()
    rows = {r["topic"]: r for r in body["topics"]}
    waves = rows["Waves"]
    assert waves["cards"] == 2 and waves["seen"] == 1 and waves["mastery_pct"] == 50.0
    assert waves["lapses"] == 1
    assert waves["avg_interval_days"] == 0.0
    heat = rows["Heat"]
    assert heat["cards"] == 1 and heat["seen"] == 0 and heat["mastery_pct"] == 0.0
    client.post("/api/sarvam/review", json={"key": "Heat::zeroth law?", "rating": "again"})
    heat = rows_after = {r["topic"]: r for r in client.get("/api/sarvam/topic-mastery").json()["topics"]}["Heat"]
    assert heat["seen"] == 1 and heat["mastery_pct"] == 100.0 and heat["lapses"] == 1
    for topic, r in rows.items():
        if topic in before:
            assert r["cards"] >= before[topic]["cards"]
    assert body["total_cards"] == sum(r["cards"] for r in body["topics"])
    assert body["total_seen"] == sum(r["seen"] for r in body["topics"])
    assert body["topics"][0]["topic"] == "Waves"


def test_what_if(client):
    client.post("/api/sarvam/cards", json={"topic": "Waves", "question": "beat q?", "answer": "diff"})
    key = "Waves::beat q?"
    body = client.get("/api/sarvam/what-if", params={"key": key}).json()
    assert body["previews"]["good"]["interval_days"] == 1
    assert body["previews"]["again"]["relearn"] is True
    assert body["current"]["reps"] == 0
    assert client.get("/api/sarvam/what-if").status_code == 400
    assert client.get("/api/sarvam/what-if", params={"key": "nope"}).status_code == 404
    client.post("/api/sarvam/review", json={"key": key, "rating": "easy"})
    body2 = client.get("/api/sarvam/what-if", params={"key": key}).json()
    assert body2["current"]["interval_days"] == body["previews"]["easy"]["interval_days"] == 1
    assert abs(body2["current"]["ease"] - body["previews"]["easy"]["ease"]) < 1e-9


def test_session_log(client):
    r = client.get("/api/sarvam/sessionlog")
    assert r.status_code == 200
    body = r.json()
    assert len(body["date"]) == 10 and body["target"] == 50
    assert body["remaining"] == max(0, body["target"] - body["reviews_today"])
    assert len(body["days"]) == 7 and body["pct"] == 0
    body2 = client.get("/api/sarvam/sessionlog", params={"target": 10}).json()
    assert body2["target"] == 10 and body2["reviews_today"] == body["reviews_today"]
    client.post("/api/sarvam/cards", json={"topic": "Phys", "question": "sl?", "answer": "a"})
    client.post("/api/sarvam/review", json={"key": "Phys::sl?", "rating": "good"})
    body3 = client.get("/api/sarvam/sessionlog").json()
    assert body3["reviews_today"] >= 1
    assert body3["sessions"] and body3["sessions"][-1]["gradings"] >= 1

def test_pace_forecast(client):
    r = client.get("/api/sarvam/paceforecast")
    assert r.status_code == 200
    body = r.json()
    assert body["days"] == 30 and len(body["projections"]) == 30
    assert body["capacity_default"] is True and body["capacity"] >= 10
    client.post("/api/sarvam/cards", json={"topic": "Phys", "question": "pf?", "answer": "a"})
    body2 = client.get("/api/sarvam/paceforecast", params={"capacity": 1, "days": 3}).json()
    assert body2["capacity_default"] is False and body2["capacity"] == 1
    assert body2["backlog_start"] >= 1
    assert body2["projections"][0]["done"] == 1
    assert len(body2["projections"]) == 3

def test_voice_grade_route(client):
    r = client.post("/api/sarvam/voicegrade",
                    json={"expected": "force equals mass times acceleration",
                          "said": "the force is equal to mass times acceleration"})
    assert r.status_code == 200
    d = r.json()
    assert isinstance(d["score"], int) and 0 <= d["score"] <= 100
    assert d["verdict"] in ("good", "close", "off")

def test_voice_grade_route_rejects_empty(client):
    r = client.post("/api/sarvam/voicegrade", json={"expected": "", "said": "x"})
    assert r.status_code == 400
def test_level_xp(client):
    empty = client.get("/api/sarvam/level-xp").json()
    assert empty["xp"] == 0 and empty["level"] == 1 and empty["xp_into_level"] == 0
    client.post("/api/sarvam/cards", json={"topic": "Optics", "question": "prism?", "answer": "dispersion"})
    key = "Optics::prism?"
    client.post("/api/sarvam/review", json={"key": key, "rating": "good"})
    body = client.get("/api/sarvam/level-xp").json()
    assert body["total_reviews"] == 1 and body["correct"] == 1
    assert body["xp"] == 15 and body["level"] == 1 and body["xp_into_level"] == 15
    client.post("/api/sarvam/review", json={"key": key, "rating": "again"})
    body = client.get("/api/sarvam/level-xp").json()
    assert body["total_reviews"] == 2 and body["correct"] == 1 and body["xp"] == 25 and body["level"] == 1 and body["xp_into_level"] == 25


def test_session_crams_when_exam_close(client):
    import datetime
    target = (datetime.datetime.now(datetime.timezone.utc)
              + datetime.timedelta(days=5)).strftime("%Y-%m-%d")
    r = client.post("/api/sarvam/countdown", json={"target_date": target})
    assert r.status_code == 200
    body = client.post("/api/sarvam/session", json={"minutes": 45}).json()
    assert body["cram"] is True
    assert 0 <= body["days_left"] < 7
    assert body["total"] == 45


def test_session_no_cram_without_target(client):
    body = client.post("/api/sarvam/session", json={"minutes": 45}).json()
    assert "cram" not in body
    assert body["total"] == 45


def test_stt_route_mock(client):
    r = client.post("/api/sarvam/stt",
                    files={"audio": ("a.webm", b"RIFFfakedata", "audio/webm")})
    assert r.status_code == 200
    d = r.json()
    assert d["mock"] is True
    assert d["provider"] == "mock"
    assert "Mock transcript" in d["text"]


def test_stt_route_empty(client):
    r = client.post("/api/sarvam/stt",
                    files={"audio": ("a.webm", b"", "audio/webm")})
    assert r.status_code == 400
