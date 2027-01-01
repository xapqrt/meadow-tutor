"""Sarvam layer tests: mock provider, feature logic, key gating. Stdlib only, no network.

Runs under pytest (repo CI on the Mac venv) and under plain unittest (keyless sandboxes),
because it imports only app.sarvam and app.sarvam_features.
"""
import base64
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # backend/

from app import sarvam, sarvam_features as sf  # noqa: E402


def _store():
    return sf.Store(Path(tempfile.mkdtemp()) / "meadow.json")


class ProviderSelection(unittest.TestCase):
    def test_mock_without_key(self):
        saved = os.environ.pop(sarvam.KEY_ENV, None)
        try:
            self.assertEqual(sarvam.get_provider().name, "mock")
        finally:
            if saved:
                os.environ[sarvam.KEY_ENV] = saved

    def test_live_without_key_raises(self):
        saved = os.environ.pop(sarvam.KEY_ENV, None)
        try:
            with self.assertRaises(sarvam.MissingKeyError):
                sarvam.LiveSarvam()
        finally:
            if saved:
                os.environ[sarvam.KEY_ENV] = saved

    def test_live_with_key_constructs(self):
        p = sarvam.LiveSarvam(key="test-key")
        self.assertEqual(p.name, "live")
        self.assertEqual(p.key, "test-key")

    def test_missing_key_message_names_the_owner_tap(self):
        try:
            sarvam.LiveSarvam()
        except sarvam.MissingKeyError as ex:
            self.assertIn("indus.sarvam.ai", str(ex))
        else:
            self.fail("expected MissingKeyError")


class MockProvider(unittest.TestCase):
    def setUp(self):
        self.p = sarvam.MockSarvam()

    def test_deterministic(self):
        m = [{"role": "user", "content": "eli5 photosynthesis"}]
        self.assertEqual(self.p.chat(m), self.p.chat(m))

    def test_flashcard_fronts_are_distinct(self):
        out = self.p.chat_json([{"role": "user", "content": "make flashcards on optics"}])
        fronts = [c["front"] for c in out["cards"]]
        self.assertGreaterEqual(len(fronts), 6)
        self.assertEqual(len(fronts), len(set(fronts)))
        backs = [c["back"] for c in out["cards"]]
        self.assertEqual(len(backs), len(set(backs)))

    def test_chat_json_quiz_shape(self):
        out = self.p.chat_json([{"role": "user", "content": "make a quiz on optics"}])
        self.assertIn("questions", out)
        self.assertGreaterEqual(len(out["questions"]), 2)
        mcq = out["questions"][0]
        self.assertIn("answer_index", mcq)
        self.assertEqual(len(mcq["options"]), 4)
        self.assertTrue(all(len(o) > 10 for o in mcq["options"]), mcq["options"])
        self.assertIn("optics", mcq["question"])

    def test_transcribe_shape(self):
        out = self.p.transcribe(b"audio-bytes")
        self.assertIn("text", out)
        self.assertIn("language_code", out)

    def test_speak_returns_base64(self):
        out = self.p.speak("namaste")
        base64.b64decode(out["audio_base64"])
        self.assertEqual(out["format"], "wav")

    def test_parse_document_pages(self):
        out = self.p.parse_document(b"fake-png")
        self.assertEqual(out["pages"], 1)
        self.assertIn("text", out)

    def test_translate_prefixes_target(self):
        out = self.p.translate("hello", "en-IN", "ta-IN")
        self.assertTrue(out["text"].startswith("[ta-IN]"))

    def test_translate_deterministic_keyless(self):
        # Mayura (mayura:v1) mock fallback: same input, same output, no key, no network.
        a = self.p.translate("photosynthesis ka matlab", "en-IN", "hi-IN")
        b = self.p.translate("photosynthesis ka matlab", "en-IN", "hi-IN")
        self.assertEqual(a, b)
        self.assertTrue(a["text"].startswith("[hi-IN]"))

    def test_extract_json_skips_prose(self):
        text = 'Sure! Here it is: {"a": 1} hope that helps {"b": [2,3]}'
        self.assertEqual(sarvam.extract_json(text), {"b": [2, 3]})

    def test_extract_json_raises_without_json(self):
        with self.assertRaises(sarvam.SarvamError):
            sarvam.extract_json("no json here at all")

    def test_prices_are_declared(self):
        for key in ("chat_in_per_1m", "stt_per_min", "tts_per_1k_chars"):
            self.assertIn(key, sarvam.PRICES)


class SRS(unittest.TestCase):
    def setUp(self):
        self.srs = sf.SRS(_store())
        self.key = self.srs.add("optics", "What is focal length?", "distance from the pole")

    def test_add_and_due(self):
        self.assertIn(self.key, self.srs.due())

    def test_good_grows_interval(self):
        self.srs.schedule(self.key, "good")
        self.assertEqual(self.srs.all_cards()[self.key]["interval_days"], 1)
        self.srs.schedule(self.key, "good")
        self.assertEqual(self.srs.all_cards()[self.key]["interval_days"], 6)

    def test_again_resets(self):
        self.srs.schedule(self.key, "good")
        self.srs.schedule(self.key, "again")
        self.assertEqual(self.srs.all_cards()[self.key]["interval_days"], 0)

    def test_hard_shrinks(self):
        self.srs.schedule(self.key, "good")
        self.srs.schedule(self.key, "good")
        self.srs.schedule(self.key, "hard")
        self.assertLess(self.srs.all_cards()[self.key]["interval_days"], 6)

    def test_easy_bumps_ease(self):
        before = self.srs.all_cards()[self.key]["ease"]
        self.srs.schedule(self.key, "easy")
        self.assertGreater(self.srs.all_cards()[self.key]["ease"], before)

    def test_bad_rating_raises(self):
        with self.assertRaises(ValueError):
            self.srs.schedule(self.key, "sort-of")


class DiaryHeatmapExam(unittest.TestCase):
    def setUp(self):
        self.store = _store()
        self.diary = sf.MistakeDiary(self.store)
        self.srs = sf.SRS(_store())

    def test_diary_add_and_filter(self):
        self.diary.add("optics", "Q1", "A", "B")
        self.diary.add("thermo", "Q2", "C", "D")
        self.assertEqual(len(self.diary.entries("optics")), 1)
        self.assertEqual(self.diary.analyze()["total"], 2)

    def test_diary_worst_ordering(self):
        for i in range(3):
            self.diary.add("optics", "Q%d" % i, "A", "B")
        self.diary.add("thermo", "Q9", "C", "D")
        self.assertEqual(self.diary.analyze()["worst"][0], "optics")

    def test_heatmap_combines_mistakes_and_overdue(self):
        self.diary.add("optics", "Q1", "A", "B")
        self.srs.add("optics", "Q2", "x")
        heat = sf.build_heatmap(self.diary, self.srs)
        self.assertEqual(heat["optics"], 3.0)  # 1 mistake + 2.0 overdue penalty

    def test_heatmap_empty(self):
        self.assertEqual(sf.build_heatmap(self.diary, self.srs), {})

    def test_exam_countdown(self):
        out = sf.exam_countdown(self.store, "2027-05-23")
        self.assertGreater(out["days_left"], 0)
        self.assertEqual(out["exam"], "JEE")

    def test_exam_countdown_hours_when_today(self):
        from datetime import datetime, timedelta, timezone
        t = (datetime.now(timezone.utc) + timedelta(hours=5)).isoformat()
        out = sf.exam_countdown(self.store, t)
        self.assertEqual(out["days_left"], 0)
        self.assertTrue(4 <= out["hours_left"] <= 6)

    def test_exam_countdown_bad_date(self):
        with self.assertRaises(ValueError):
            sf.exam_countdown(self.store, "May 23")

    def test_run_exam_scores(self):
        questions = [{"id": "q1", "options": ["a", "b"], "answer_index": 0},
                     {"id": "q2", "options": ["a", "b"], "answer_index": 1}]
        out = sf.run_exam(questions, {"q1": 0, "q2": 0}, store=self.store)
        self.assertEqual(out["score"], 1)
        self.assertEqual(out["of"], 2)
        self.assertEqual(len(self.store.read()["exams"]), 1)


class SarvamFeatures(unittest.TestCase):
    def setUp(self):
        self.p = sarvam.MockSarvam()
        self.srs = sf.SRS(_store())
        self.srs.add("optics", "What is focal length?", "pole se doori")

    def test_product_map_has_the_nine(self):
        pm = sf.product_map()
        for name in ("voice_revision", "notes_to_quiz", "eli5_hinglish", "spaced_repetition",
                     "doubt_solver", "jee_exam_mode", "teach_back", "mistake_diary",
                     "daily_audio_revision"):
            self.assertIn(name, pm)
        self.assertEqual(pm["voice_revision"], ["saaras:v4", "sarvam-105b", "bulbul:v4-flash"])
        self.assertEqual(pm["notes_to_quiz"], ["sarvam-vision-v1", "sarvam-105b"])

    def test_eli5_hinglish(self):
        out = sf.eli5("photosynthesis", provider=self.p)
        self.assertIn("Mock ELI5", out["text"])

    def test_eli5_with_translate(self):
        out = sf.eli5("photosynthesis", target_lang="ta-IN", provider=self.p)
        self.assertTrue(out["text"].startswith("[ta-IN]"))

    def test_ladder_three_levels(self):
        out = sf.explanation_ladder("thermo", provider=self.p)
        self.assertEqual(sorted(out["ladder"]), ["eli15", "eli5", "jee"])

    def test_notes_to_quiz(self):
        out = sf.notes_to_quiz(b"handwriting", provider=self.p)
        self.assertIn("Mock notes text", out["notes_text"])
        self.assertIn("questions", out["quiz"])

    def test_doubt_solver_steps(self):
        out = sf.doubt_solver("why is the sky blue", provider=self.p)
        self.assertEqual(len(out["steps"]), 3)
        self.assertIn("answer", out)

    def test_question_bank(self):
        bank = sf.generate_question_bank("kinematics", 2, provider=self.p)
        self.assertEqual(len(bank), 2)

    def test_marking_scheme(self):
        out = sf.grade_with_marking_scheme("Q", "my answer", 4, provider=self.p)
        self.assertIn("marks", out)
        self.assertIn("examiner_note", out)

    def test_teach_back_text(self):
        out = sf.teach_back("optics", "light bends because...", provider=self.p)
        self.assertIn("coverage", out["grade"])

    def test_teach_back_with_audio_uses_stt(self):
        out = sf.teach_back("optics", None, audio=b"voice", provider=self.p)
        self.assertIn("Mock transcript", out["transcript"])

    def test_daily_audio_with_due(self):
        out = sf.daily_audio_revision(self.srs, provider=self.p)
        self.assertIn("lines", out)
        self.assertEqual(len(out["cards"]), 1)
        base64.b64decode(out["audio"]["audio_base64"])

    def test_daily_audio_empty_falls_back(self):
        empty = sf.SRS(_store())
        out = sf.daily_audio_revision(empty, provider=self.p)
        self.assertEqual(out["lines"], ["Aaj kuch due nahi, kal ke liye taiyaar raho."])

    def test_audio_flashcards(self):
        out = sf.audio_flashcards(self.srs, provider=self.p)
        self.assertEqual(len(out), 1)
        self.assertIn("audio", out[0])

    def test_voice_revision(self):
        out = sf.voice_revision(self.srs, b"voice-bytes", provider=self.p)
        self.assertIn("Mock transcript", out["heard"])
        self.assertIn("verdict", out)

    def test_cheat_sheet(self):
        out = sf.cheat_sheet("optics", "lens formula notes", provider=self.p)
        self.assertEqual(len(out["bullets"]), 5)

    def test_panic_mode_orders_by_risk(self):
        diary = sf.MistakeDiary(_store())
        diary.add("thermo", "Q", "A", "B")
        self.srs.add("optics", "Q2", "x")
        plan = sf.panic_mode(diary, self.srs, provider=self.p)
        self.assertEqual(plan["topics"][0], "optics")  # 2.0 overdue beats 1.0 mistake
        self.assertIn("script", plan)

    def test_panic_mode_empty(self):
        plan = sf.panic_mode(sf.MistakeDiary(_store()), sf.SRS(_store()), provider=self.p)
        self.assertEqual(plan["topics"], [])
        self.assertEqual(len(plan["steps"]), 1)

    def test_registry_size(self):
        self.assertGreaterEqual(len(sf.FEATURES), 16)


if __name__ == "__main__":
    unittest.main()


class SessionCompose(unittest.TestCase):
    def setUp(self):
        # one file per store: the stores overwrite their whole dict on write,
        # so a shared file would clobber the other component's key
        self.diary = sf.MistakeDiary(_store())
        self.srs = sf.SRS(_store())

    def test_totals_match_requested(self):
        out = sf.session_compose(self.diary, self.srs, 45)
        self.assertEqual(out['total'], 45)
        self.assertEqual(out['minutes'], 45)

    def test_empty_falls_back_to_mixed(self):
        out = sf.session_compose(self.diary, self.srs, 30)
        self.assertEqual(out['blocks'][0]['topic'], 'mixed')

    def test_weakest_topic_first(self):
        for i in range(3):
            self.diary.add('optics', 'Q%d' % i, 'A', 'B')
        self.diary.add('thermo', 'Q9', 'C', 'D')
        out = sf.session_compose(self.diary, self.srs, 45)
        self.assertEqual(out['blocks'][0]['topic'], 'optics')

    def test_mode_rotation(self):
        self.diary.add('optics', 'Q1', 'A', 'B')
        self.diary.add('thermo', 'Q2', 'C', 'D')
        self.diary.add('chem', 'Q3', 'E', 'F')
        out = sf.session_compose(self.diary, self.srs, 45)
        self.assertEqual([b['mode'] for b in out['blocks']],
                         ['recall', 'practice', 'teach-back'])

    def test_deterministic(self):
        self.diary.add('optics', 'Q1', 'A', 'B')
        self.assertEqual(sf.session_compose(self.diary, self.srs, 45),
                         sf.session_compose(self.diary, self.srs, 45))

    def test_clamps_low_minutes(self):
        out = sf.session_compose(self.diary, self.srs, 1)
        self.assertEqual(out['total'], 3)

    def test_cram_fronts_overdue(self):
        for i in range(3):
            self.diary.add('optics', 'Q%d' % i, 'A', 'B')
        self.diary.add('thermo', 'Q9', 'C', 'D')
        self.srs.add('optics', 'lens law?', 'converges')
        out = sf.session_compose(self.diary, self.srs, 45, exam_days_left=5)
        self.assertTrue(out['cram'])
        self.assertEqual(out['days_left'], 5)
        self.assertEqual(out['overdue_cards'], 1)
        self.assertEqual(out['blocks'][0]['mode'], 'recall')
        self.assertTrue(out['blocks'][0]['overdue'])
        self.assertEqual(out['blocks'][1]['topic'], 'optics')
        self.assertEqual(out['total'], 45)

    def test_cram_on_exam_day(self):
        out = sf.session_compose(self.diary, self.srs, 30, exam_days_left=0)
        self.assertTrue(out['cram'])
        self.assertEqual(out['days_left'], 0)
        self.assertEqual(out['total'], 30)

    def test_cram_far_from_exam_unchanged(self):
        self.srs.add('optics', 'lens?', 'focal')
        out = sf.session_compose(self.diary, self.srs, 45, exam_days_left=10)
        plain = sf.session_compose(self.diary, self.srs, 45)
        self.assertEqual(out, plain)
        self.assertNotIn('cram', out)

    def test_cram_week_boundary_is_seven(self):
        self.srs.add('optics', 'lens?', 'focal')
        out = sf.session_compose(self.diary, self.srs, 45, exam_days_left=7)
        self.assertNotIn('cram', out)


class DoubtChain(unittest.TestCase):
    def test_two_levels_in_order(self):
        out = sf.doubt_chain('why does integration by parts work')
        self.assertEqual([s['level'] for s in out['steps']], [1, 2])
        self.assertIn('integration by parts', out['steps'][0]['question'])

    def test_empty_doubt_gives_no_steps(self):
        self.assertEqual(sf.doubt_chain('   ')['steps'], [])

    def test_deterministic(self):
        self.assertEqual(sf.doubt_chain('snells law?'), sf.doubt_chain('snells law?'))


class LoadBalance(unittest.TestCase):
    def test_total_always_equals_budget(self):
        out = sf.load_balance([{'topic': 'thermo', 'exam_days': 5, 'weakness': 80},
                               {'topic': 'optics', 'exam_days': 20, 'weakness': 40}], 50)
        self.assertEqual(out['total'], 50)
        self.assertEqual(sum(a['minutes'] for a in out['allocations']), 50)

    def test_weaker_sooner_gets_more(self):
        out = sf.load_balance([{'topic': 'a', 'exam_days': 2, 'weakness': 90},
                               {'topic': 'b', 'exam_days': 30, 'weakness': 10}], 60)
        self.assertGreater(out['allocations'][0]['minutes'], out['allocations'][1]['minutes'])

    def test_empty_inputs(self):
        self.assertEqual(sf.load_balance([], 30)['allocations'], [])
        self.assertEqual(sf.load_balance([{'topic': 'x'}], 0)['total'], 0)

    def test_deterministic(self):
        a = sf.load_balance([{'topic': 'k', 'exam_days': 3, 'weakness': 50}], 40)
        self.assertEqual(a, sf.load_balance([{'topic': 'k', 'exam_days': 3, 'weakness': 50}], 40))


class RunRate(unittest.TestCase):
    def test_on_track_when_pace_meets_target(self):
        out = sf.run_rate(10, 100, 700, 140)
        self.assertEqual(out['verdict'], 'on track')
        self.assertEqual(out['required_daily'], 4)

    def test_behind_reports_shortfall(self):
        out = sf.run_rate(10, 100, 70, 500)
        self.assertEqual(out['verdict'], 'behind')
        self.assertEqual(out['shortfall'], 300)

    def test_target_met(self):
        out = sf.run_rate(5, 500, 700, 500)
        self.assertEqual(out['verdict'], 'on track')
        self.assertEqual(out['required_daily'], 0)

    def test_exam_day_reached_with_cards_unseen(self):
        out = sf.run_rate(0, 100, 70, 500)
        self.assertEqual(out['verdict'], 'behind')
        self.assertEqual(out['shortfall'], 400)

    def test_deterministic(self):
        self.assertEqual(sf.run_rate(3, 10, 21, 40), sf.run_rate(3, 10, 21, 40))


class SessionLog(unittest.TestCase):
    """session_log: today's grading sessions vs a daily target."""

    def _srs_with_history(self, entries):
        store = _store()
        store.write({"cards": {"Optics::q1": {"topic": "Optics", "question": "q1", "answer": "a",
                                              "ease": 2.5, "interval_days": 0, "reps": 1,
                                              "due": sf._now(), "history": entries}}})
        return sf.SRS(store)

    def _today(self):
        from datetime import datetime, timedelta, timezone
        return (datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)).date().isoformat()

    def test_gap_splits_sessions_and_counts_days(self):
        d = self._today()
        from datetime import datetime, timedelta as _td, timezone
        dm1 = (datetime.now(timezone.utc) + _td(hours=5, minutes=30)).date() - _td(days=1)
        srs = self._srs_with_history([
            {"at": f"{d}T05:00:00+00:00", "rating": "good"},   # IST 10:30, day d
            {"at": f"{d}T05:10:00+00:00", "rating": "again"},  # IST 10:40, same session
            {"at": f"{d}T07:00:00+00:00", "rating": "good"},   # IST 12:30, new session
            {"at": f"{dm1}T10:00:00+00:00", "rating": "good"},  # IST 15:30 yesterday (UTC dm1)
        ])
        out = sf.session_log(srs, target=4)
        self.assertEqual(len(out["sessions"]), 2)
        self.assertEqual(out["sessions"][0]["gradings"], 2)
        self.assertEqual(out["sessions"][0]["recalled"], 1)
        self.assertEqual(out["sessions"][0]["minutes"], 10)
        self.assertEqual(out["sessions"][1]["gradings"], 1)
        self.assertEqual(out["reviews_today"], 3)
        self.assertEqual(out["remaining"], 1)
        self.assertEqual(out["pct"], 75)
        self.assertEqual(out["date"], d)
        self.assertEqual(len(out["days"]), 7)
        self.assertEqual(out["days"][-1]["date"], d)
        self.assertEqual(out["days"][-2]["reviews"], 1)  # yesterday's grading
        self.assertEqual(out["days"][-1]["reviews"], 3)
        self.assertEqual(out["reviews_window"], 4)

    def test_empty_deck(self):
        out = sf.session_log(sf.SRS(_store()), target=50)
        self.assertEqual(out["reviews_today"], 0)
        self.assertEqual(out["sessions"], [])
        self.assertEqual(out["remaining"], 50)
        self.assertEqual(out["pct"], 0)
        self.assertEqual([d["reviews"] for d in out["days"]], [0] * 7)

    def test_over_target_caps_pct(self):
        d = self._today()
        srs = self._srs_with_history([
            {"at": f"{d}T05:00:00+00:00", "rating": "good"},
            {"at": f"{d}T05:01:00+00:00", "rating": "good"},
        ])
        out = sf.session_log(srs, target=1)
        self.assertEqual(out["remaining"], 0)
        self.assertEqual(out["pct"], 100)

    def test_deterministic(self):
        d = self._today()
        srs = self._srs_with_history([{"at": f"{d}T05:00:00+00:00", "rating": "easy"}])
        self.assertEqual(sf.session_log(srs), sf.session_log(srs))

class PaceForecast(unittest.TestCase):
    """pace_forecast: projected SRS backlog at a daily capacity."""

    def _srs_with_cards(self, rows):
        store = _store()
        data = {}
        for i, (due, interval, reps) in enumerate(rows):
            data["Optics::q%d" % i] = {"topic": "Optics", "question": "q%d" % i,
                                       "answer": "a", "ease": 2.5,
                                       "interval_days": interval, "reps": reps,
                                       "due": due, "history": []}
        store.write({"cards": data})
        return sf.SRS(store)

    def test_backlog_clears_today_with_big_capacity(self):
        srs = self._srs_with_cards([(sf._now(), 0, 0)] * 3)
        out = sf.pace_forecast(srs, days=3, capacity=10)
        self.assertEqual(out["backlog_start"], 3)
        self.assertEqual(out["projections"][0]["due"], 3)
        self.assertEqual(out["projections"][0]["done"], 3)
        self.assertEqual(out["projections"][0]["backlog"], 0)
        self.assertEqual(out["catch_up_date"], out["projections"][0]["date"])
        self.assertEqual(out["end_backlog"], 0)

    def test_capacity_limits_daily_and_carries_backlog(self):
        srs = self._srs_with_cards([(sf._now(), 0, 0)] * 5)
        out = sf.pace_forecast(srs, days=2, capacity=2)
        self.assertEqual(out["projections"][0]["due"], 5)
        self.assertEqual(out["projections"][0]["done"], 2)
        self.assertEqual(out["projections"][0]["backlog"], 3)
        self.assertIsNone(out["catch_up_date"])
        self.assertEqual(out["end_backlog"], out["projections"][1]["backlog"])

    def test_resurfaced_card_stays_away_for_its_interval(self):
        # one learned card, interval 6: done today, next due in 6 days
        srs = self._srs_with_cards([(sf._now(), 6, 2)])
        out = sf.pace_forecast(srs, days=8, capacity=10)
        self.assertEqual(out["projections"][0]["done"], 1)
        self.assertEqual(out["projections"][0]["backlog"], 0)
        for row in out["projections"][1:6]:
            self.assertEqual(row["due"], 0)

    def test_empty_store_is_clear_and_deterministic(self):
        srs = sf.SRS(_store())
        out = sf.pace_forecast(srs, days=5, capacity=10)
        self.assertEqual(out["backlog_start"], 0)
        self.assertIsNone(out["catch_up_date"])
        self.assertEqual([p["backlog"] for p in out["projections"]], [0] * 5)
        self.assertEqual(sf.pace_forecast(srs, days=5, capacity=10), out)

def test_voice_grade_perfect():
    r = sf.voice_grade("force equals mass times acceleration", "force equals mass times acceleration")
    assert r["score"] == 100 and r["verdict"] == "good" and r["missing"] == []

def test_voice_grade_good():
    r = sf.voice_grade("force equals mass times acceleration", "the force is equal to mass times acceleration")
    assert r["score"] >= 75 and r["verdict"] == "good"

def test_voice_grade_close():
    r = sf.voice_grade("velocity is displacement over time", "velocity is displacement")
    assert 45 <= r["score"] < 75 and r["verdict"] == "close"

def test_voice_grade_off():
    r = sf.voice_grade("mitochondria is the powerhouse of the cell", "chloroplast does photosynthesis")
    assert r["score"] < 45 and r["verdict"] == "off"

def test_voice_grade_missing_and_extra():
    r = sf.voice_grade("force equals mass times acceleration", "force equals mass times energy")
    assert "acceleration" in r["missing"] and "energy" in r["extra"]

def test_voice_grade_rejects_empty():
    import pytest
    with pytest.raises(ValueError):
        sf.voice_grade("", "hello")
    with pytest.raises(ValueError):
        sf.voice_grade("hello", "   ")

def test_provider_flips_live_when_key_set(monkeypatch):
    import pytest
    monkeypatch.setenv("SARVAM_API_KEY", "test-key-not-real")
    assert sarvam.get_provider().name == "live"
    assert sarvam.get_provider(require_live=True).name == "live"

def test_provider_require_live_without_key(monkeypatch):
    import pytest
    monkeypatch.delenv("SARVAM_API_KEY", raising=False)
    # the live provider refuses to construct without the key: the failure is
    # loud and immediate, not a half-wired call that would hit the network
    with pytest.raises(sarvam.MissingKeyError):
        sarvam.get_provider(require_live=True)

def test_all_five_products_have_both_provider_paths():
    # Saaras STT, sarvam-105b chat, Bulbul TTS, Document AI/Vision, Mayura translate:
    # every product must exist on BOTH the keyless mock and the live provider.
    methods = ["chat", "transcribe", "speak", "parse_document", "translate"]
    for m in methods:
        assert hasattr(sarvam.MockSarvam, m), "mock missing %s" % m
        assert hasattr(sarvam.LiveSarvam, m), "live missing %s" % m



class Calibration(unittest.TestCase):
    def test_overconfident_topic(self):
        out = sf.calibration([{'topic': 'chem', 'predicted': 90, 'actual': 60}])
        self.assertEqual(out['topics'][0]['verdict'], 'overconfident')
        self.assertEqual(out['topics'][0]['gap'], 30.0)

    def test_calibrated_boundary(self):
        out = sf.calibration([{'topic': 'math', 'predicted': 70, 'actual': 69}])
        self.assertEqual(out['topics'][0]['verdict'], 'calibrated')

    def test_topic_filter(self):
        out = sf.calibration([{'topic': 'a', 'predicted': 80, 'actual': 50},
                              {'topic': 'b', 'predicted': 55, 'actual': 60}], topic='b')
        self.assertEqual(len(out['topics']), 1)
        self.assertEqual(out['topics'][0]['topic'], 'b')

    def test_empty(self):
        self.assertEqual(sf.calibration([])['topics'], [])

    def test_deterministic(self):
        recs = [{'topic': 'x', 'predicted': 70, 'actual': 65}]
        self.assertEqual(sf.calibration(recs), sf.calibration(recs))


class Interleave(unittest.TestCase):
    def test_count_exact(self):
        out = sf.interleave([{'topic': 'a', 'weight': 1}, {'topic': 'b', 'weight': 1}], 7)
        self.assertEqual(out['count'], 7)
        self.assertEqual(len(out['slots']), 7)

    def test_proportional_quota(self):
        out = sf.interleave([{'topic': 'a', 'weight': 3}, {'topic': 'b', 'weight': 1}], 8)
        got = {}
        for s in out['slots']:
            got[s['topic']] = got.get(s['topic'], 0) + 1
        self.assertEqual(got, {'a': 6, 'b': 2})

    def test_equal_weights_alternate(self):
        out = sf.interleave([{'topic': 'a', 'weight': 1}, {'topic': 'b', 'weight': 1}], 4)
        seq = [s['topic'] for s in out['slots']]
        self.assertEqual(seq, ['a', 'b', 'a', 'b'])

    def test_empty(self):
        self.assertEqual(sf.interleave([], 5)['slots'], [])
        self.assertEqual(sf.interleave([{'topic': 'a'}], 0)['slots'], [])

    def test_deterministic(self):
        self.assertEqual(sf.interleave([{'topic': 'x', 'weight': 2}], 5),
                         sf.interleave([{'topic': 'x', 'weight': 2}], 5))
def test_readiness_forecast_flags_backlog_topic():
    srs = sf.SRS(_store())
    k = srs.add("Thermodynamics", "What is entropy?", "a measure of disorder")
    srs.schedule(k, "good")  # due tomorrow: reviewed recently, nothing overdue
    srs.add("Optics", "focal length of a concave mirror?", "negative")
    out = sf.readiness_forecast(srs, exam_days=30)
    assert out["topics"]["Thermodynamics"]["risk"] == "low"
    assert out["topics"]["Optics"]["risk"] == "high"
    assert out["topics"]["Optics"]["readiness_pct"] == 0
    assert out["at_risk"] == ["Optics"] and out["ready_topics"] == ["Thermodynamics"]
    assert out["overall_readiness_pct"] == 50

def test_readiness_forecast_flags_reviews_landing_after_exam():
    srs = sf.SRS(_store())
    k = srs.add("Kinematics", "v = ?", "u + at")
    for _ in range(4):
        srs.schedule(k, "good")  # interval grows 1 -> 6 -> 15 -> 39 days
    out = sf.readiness_forecast(srs, exam_days=30)
    t = out["topics"]["Kinematics"]
    assert t["reviews_after_exam"] == 1 and t["readiness_pct"] == 100
    # the scheduler thinks this card is safe; the calendar disagrees
    assert t["risk"] == "high" and out["at_risk"] == ["Kinematics"]

def test_readiness_forecast_empty_deck():
    out = sf.readiness_forecast(sf.SRS(_store()), exam_days=30)
    assert out["overall_readiness_pct"] is None
    assert out["topics"] == {} and out["at_risk"] == [] and out["ready_topics"] == []


class WeaknessDelta(unittest.TestCase):
    def test_improved_topic(self):
        out = sf.weakness_delta({'chem': 80}, {'chem': 60})
        self.assertEqual(out['topics'][0]['verdict'], 'improved')
        self.assertEqual(out['best'], 'chem')

    def test_stuck_and_worse(self):
        out = sf.weakness_delta({'a': 50, 'b': 40, 'c': 30},
                                {'a': 48, 'b': 52, 'c': 30})
        v = {r['topic']: r['verdict'] for r in out['topics']}
        self.assertEqual(v, {'a': 'stuck', 'b': 'worse', 'c': 'stuck'})
        self.assertEqual(out['worst'], 'b')

    def test_topic_missing_on_one_side_is_ignored(self):
        out = sf.weakness_delta({'a': 50, 'ghost': 70}, {'a': 40})
        self.assertEqual([r['topic'] for r in out['topics']], ['a'])

    def test_empty(self):
        self.assertEqual(sf.weakness_delta({}, {})['topics'], [])

    def test_deterministic(self):
        self.assertEqual(sf.weakness_delta({'x': 60}, {'x': 55}),
                         sf.weakness_delta({'x': 60}, {'x': 55}))


class ExamEveTriage(unittest.TestCase):
    def test_keeps_highest_density_first(self):
        out = sf.exam_eve_triage([{'topic': 'cheap', 'marks': 40, 'hours': 2},
                                  {'topic': 'costly', 'marks': 30, 'hours': 6}], 5)
        self.assertEqual([k['topic'] for k in out['keep']], ['cheap'])
        self.assertEqual(out['hours_used'], 2.0)

    def test_budget_respected_and_drops_named(self):
        out = sf.exam_eve_triage([{'topic': 'a', 'marks': 50, 'hours': 2},
                                  {'topic': 'b', 'marks': 60, 'hours': 3},
                                  {'topic': 'c', 'marks': 10, 'hours': 4}], 5)
        self.assertEqual([k['topic'] for k in out['keep']], ['a', 'b'])
        self.assertEqual(out['dropped'], [{'topic': 'c', 'marks_forgone': 10.0}])
        self.assertEqual(out['marks_forgone'], 10.0)

    def test_zero_hours_drops_all(self):
        out = sf.exam_eve_triage([{'topic': 'a', 'marks': 50, 'hours': 2}], 0)
        self.assertEqual(out['keep'], [])
        self.assertEqual(out['marks_forgone'], 50.0)

    def test_deterministic(self):
        t = [{'topic': 'x', 'marks': 20, 'hours': 1}]
        self.assertEqual(sf.exam_eve_triage(t, 2), sf.exam_eve_triage(t, 2))


class SpacedReview(unittest.TestCase):
    def test_worse_topic_due_next_day(self):
        out = sf.spaced_review([{'topic': 'chem', 'date': '2026-12-28', 'verdict': 'worse'}], '2026-12-29')
        self.assertEqual(out['due'][0]['topic'], 'chem')
        self.assertEqual(out['due'][0]['interval_days'], 1)

    def test_improved_streak_expands_interval(self):
        out = sf.spaced_review([{'topic': 'a', 'date': '2026-12-20', 'verdict': 'improved'},
                                {'topic': 'a', 'date': '2026-12-26', 'verdict': 'improved'}], '2026-12-29')
        row = out['waiting'][0]
        self.assertEqual(row['interval_days'], 6)
        self.assertEqual(row['streak'], 2)

    def test_due_ordering_worst_first(self):
        out = sf.spaced_review([{'topic': 'ok', 'date': '2026-12-25', 'verdict': 'stuck'},
                                {'topic': 'bad', 'date': '2026-12-25', 'verdict': 'worse'}], '2026-12-29')
        self.assertEqual([r['topic'] for r in out['due']], ['bad', 'ok'])

    def test_empty(self):
        self.assertEqual(sf.spaced_review([], '2026-12-29'),
                         {'today': '2026-12-29', 'due': [], 'waiting': []})

    def test_unknown_verdict_counts_as_stuck(self):
        out = sf.spaced_review([{'topic': 'x', 'date': '2026-12-26', 'verdict': 'meh'}], '2026-12-29')
        self.assertEqual(out['due'][0]['last_verdict'], 'stuck')


class MockVolatility(unittest.TestCase):
    def test_steady_scores(self):
        out = sf.mock_volatility([180, 182, 181, 179])
        self.assertEqual(out['spread_verdict'], 'steady')

    def test_swingy_scores(self):
        out = sf.mock_volatility([220, 120, 210, 110])
        self.assertEqual(out['spread_verdict'], 'swingy')

    def test_trend_up(self):
        out = sf.mock_volatility([100, 100, 150, 150])
        self.assertEqual(out['trend'], 'up')

    def test_dict_scores_and_bad_rows_skipped(self):
        out = sf.mock_volatility([{'score': 180}, {'score': 182}, {'note': 'x'}, 181])
        self.assertEqual(out['n'], 3)

    def test_empty(self):
        self.assertEqual(sf.mock_volatility([])['n'], 0)


class MockMissed(unittest.TestCase):
    SECTIONS = [{"subject": "physics", "questions": [{"id": "q1", "question": "What is Newton's second law?", "answer_index": 1, "options": ["a", "b"]}, {"id": "q2", "question": "State Hooke's law.", "answer_index": 0, "options": ["x", "y"]}]}]

    class _Store:
        def __init__(self):
            self.d = {}
        def read(self):
            return self.d
        def write(self, d):
            self.d = d

    class _P:
        def chat_json(self, messages):
            return {"marks": 4, "notes": "ok"}

    def test_missed_count_and_drill(self):
        st = self._Store()
        r = sf.mock_test_postmortem(self.SECTIONS, {"q1": 0}, store=st)
        self.assertEqual(r["missed_count"], 2)
        d = sf.mock_test_missed_drill(st)
        self.assertEqual([q["id"] for q in d["questions"]], ["q1", "q2"])
        self.assertIsNone(d["questions"][0]["options"])
        self.assertIn("missed", d["reason"])

    def test_postmortem_records_missed_ids(self):
        st = self._Store()
        r = sf.mock_test_postmortem(self.SECTIONS, {"q1": 0}, store=st)
        self.assertEqual(sorted(r["missed_ids"]), ["q1", "q2"])
        self.assertEqual(r["missed_count"], len(r["missed_ids"]))
        subs = [d["subject"] for d in r["detail"] if d.get("right") is False]
        self.assertEqual(r["missed_subjects"], {s: subs.count(s) for s in set(subs)})

    def test_no_mocks_empty(self):
        d = sf.mock_test_missed_drill(self._Store())
        self.assertEqual(d["questions"], [])

    def test_submit_grades_and_logs_drill_row(self):
        st = self._Store()
        sf.mock_test_postmortem(self.SECTIONS, {}, store=st)
        res = sf.mock_test_missed_drill_submit(
            st, {"q1": "force equals mass times acceleration", "q2": "F equals kx"},
            provider=self._P())
        self.assertEqual(res["type"], "drill")
        self.assertEqual(res["score"], 8.0)
        self.assertIn("cleared", res["drill_next"])
        self.assertEqual(sf.mock_test_history(st, kind="drill")["count"], 1)

    def test_submit_blank_scores_zero(self):
        st = self._Store()
        sf.mock_test_postmortem(self.SECTIONS, {}, store=st)
        res = sf.mock_test_missed_drill_submit(st, {"q1": ""}, provider=self._P())
        self.assertEqual(res["score"], 0.0)
        self.assertIn("still missed after the retry", res["drill_next"])


class MockTimings(unittest.TestCase):
    SECTIONS = [{"subject": "physics", "questions": [{"id": "q1", "question": "What is 2+2?", "answer_index": 1, "options": ["3", "4"]}]}]

    def test_postmortem_fastest_slowest_answered_ids(self):
        """0915 fire (queue row: postmortem JSON gains fastest/slowest answered
        question ids): min/max by seconds over answered+timed rows only."""
        secs = [{"subject": "physics", "questions": [
            {"id": "q1", "question": "slow one?", "answer_index": 1, "options": ["3", "4"]},
            {"id": "q2", "question": "fast one?", "answer_index": 0, "options": ["3", "4"]}]}]
        r = sf.mock_test_postmortem(secs, {"q1": 1, "q2": 0},
                                    timings={"q1": 40.0, "q2": 5.5})
        self.assertEqual(r["fastest_qid"], "q2")
        self.assertEqual(r["fastest_seconds"], 5.5)
        self.assertEqual(r["slowest_qid"], "q1")
        self.assertEqual(r["slowest_seconds"], 40.0)

    def test_postmortem_fastest_slowest_skip_unanswered(self):
        secs = [{"subject": "physics", "questions": [
            {"id": "q1", "question": "answered?", "answer_index": 1, "options": ["3", "4"]},
            {"id": "q2", "question": "blank?", "answer_index": 0, "options": ["3", "4"]}]}]
        r = sf.mock_test_postmortem(secs, {"q1": 1},
                                    timings={"q1": 12.4, "q2": 3.0})
        self.assertEqual(r["fastest_qid"], "q1")
        self.assertEqual(r["slowest_qid"], "q1")
        self.assertNotIn("q2", (r["fastest_qid"], r["slowest_qid"]))

    def test_postmortem_fastest_slowest_absent_without_timings(self):
        r = sf.mock_test_postmortem(self.SECTIONS, {"q1": 1})
        self.assertNotIn("fastest_qid", r)
        self.assertNotIn("slowest_qid", r)

    class _HistStore:
        def __init__(self):
            self.d = {}
        def read(self):
            return self.d
        def write(self, d):
            self.d = d

    def test_history_rows_carry_fastest_slowest(self):
        """0945 fire (queue row: history rows carry a fastest/slowest qid
        summary; no per_question_seconds in history rows)."""
        st = self._HistStore()
        sf.mock_test_postmortem(self.SECTIONS, {"q1": 1}, store=st, timings={"q1": 12.4})
        rows = sf.mock_test_history(st)["tests"]
        self.assertEqual(rows[0]["fastest_qid"], "q1")
        self.assertEqual(rows[0]["fastest_seconds"], 12.4)
        self.assertEqual(rows[0]["slowest_qid"], "q1")
        self.assertNotIn("per_question_seconds", rows[0])

    def test_history_rows_fastest_slowest_absent_for_old_rows(self):
        st = self._HistStore()
        sf.mock_test_postmortem(self.SECTIONS, {"q1": 1}, store=st)
        rows = sf.mock_test_history(st)["tests"]
        self.assertIsNone(rows[0]["fastest_qid"])
        self.assertIsNone(rows[0]["slowest_seconds"])

    def test_postmortem_records_per_question_seconds(self):
        r = sf.mock_test_postmortem(self.SECTIONS, {"q1": 1}, timings={"q1": 12.4})
        self.assertEqual(r["per_question_seconds"], {"q1": 12.4})
        self.assertEqual(r["detail"][0]["seconds"], 12.4)

    def test_no_timings_stays_deterministic(self):
        r = sf.mock_test_postmortem(self.SECTIONS, {"q1": 1})
        self.assertNotIn("per_question_seconds", r)
        self.assertNotIn("seconds", r["detail"][0])


class StreakFreezeMercy(unittest.TestCase):
    class _Srs:
        def __init__(self, cards):
            self._c = cards
        def all_cards(self):
            return self._c

    def test_freezes_used_reported(self):
        # 7 active days, a 2-day gap the mercy rule bridges, then 8 more:
        # earned 2, one bridged, one left.
        ats = [f"2026-12-{d}T10:00:00+00:00" for d in
               ["15", "16", "17", "18", "19", "20", "21", "23", "24", "25", "26", "27", "28", "29", "30"]]
        r = sf.study_streak(self._Srs({"k": {"history": [{"at": a} for a in ats]}}),
                            now="2026-12-30T06:00:00+00:00")
        self.assertEqual(r["freezes_used"], 1)
        self.assertEqual(r["freezes_earned"], 2)
        self.assertEqual(r["freezes_left"], 1)

    def test_no_bridge_zero_used(self):
        ats = ["2026-12-24T10:00:00+00:00", "2026-12-25T10:00:00+00:00",
               "2026-12-27T10:00:00+00:00", "2026-12-28T10:00:00+00:00",
               "2026-12-29T10:00:00+00:00", "2026-12-30T10:00:00+00:00"]
        r = sf.study_streak(self._Srs({"k": {"history": [{"at": a} for a in ats]}}),
                            now="2026-12-30T06:00:00+00:00")
        self.assertEqual(r["freezes_used"], 0)
        self.assertEqual(r["freezes_earned"] - r["freezes_left"], r["freezes_used"])


class MockElapsed(unittest.TestCase):
    SECTIONS = [{"subject": "physics", "questions": [{"id": "q1", "question": "What is 2+2?", "answer_index": 1, "options": ["3", "4"]}]}]

    class _Store:
        def __init__(self):
            self.data = {}
        def read(self):
            return self.data
        def write(self, d):
            self.data = d

    def test_elapsed_seconds_stored_and_in_history(self):
        st = self._Store()
        r = sf.mock_test_postmortem(self.SECTIONS, {"q1": 1}, 45, store=st, elapsed_seconds=600)
        self.assertEqual(r["elapsed_seconds"], 600)
        h = sf.mock_test_history(st)
        self.assertEqual(h["tests"][0]["elapsed_seconds"], 600)

    def test_no_elapsed_stays_absent(self):
        st = self._Store()
        r = sf.mock_test_postmortem(self.SECTIONS, {"q1": 1}, 45, store=st)
        self.assertNotIn("elapsed_seconds", r)
        self.assertIsNone(sf.mock_test_history(st)["tests"][0]["elapsed_seconds"])


class CardLeeches(unittest.TestCase):
    def test_three_fails_in_last_five_is_a_leech(self):
        out = sf.card_leeches([{'card': 'c1', 'ok': False}, {'card': 'c1', 'ok': True},
                               {'card': 'c1', 'ok': True}, {'card': 'c1', 'ok': False},
                               {'card': 'c1', 'ok': False}])
        self.assertEqual(out['leeches'][0]['card'], 'c1')
        self.assertEqual(out['leeches'][0]['last5_fails'], 3)

    def test_old_fails_recovered_are_not_leeches(self):
        out = sf.card_leeches([{'card': 'c2', 'ok': False}, {'card': 'c2', 'ok': False},
                               {'card': 'c2', 'ok': True}, {'card': 'c2', 'ok': True},
                               {'card': 'c2', 'ok': True}, {'card': 'c2', 'ok': True}])
        self.assertEqual(out['leeches'], [])
        self.assertEqual(out['clean'], 1)

    def test_worst_leeched_first(self):
        out = sf.card_leeches([{'card': 'a', 'ok': False}, {'card': 'a', 'ok': False},
                               {'card': 'a', 'ok': False}, {'card': 'a', 'ok': False},
                               {'card': 'b', 'ok': False}, {'card': 'b', 'ok': True},
                               {'card': 'b', 'ok': False}, {'card': 'b', 'ok': False}])
        self.assertEqual([l['card'] for l in out['leeches']], ['a', 'b'])

    def test_bad_rows_skipped(self):
        out = sf.card_leeches([{'card': 'c3', 'ok': False}, {'junk': 1}, {'card': 'c3', 'ok': False}])
        self.assertEqual(out['checked'], 1)

    def test_empty(self):
        self.assertEqual(sf.card_leeches([]), {'leeches': [], 'checked': 0, 'clean': 0})


class MistakeRecurrence(unittest.TestCase):
    def test_two_in_window_is_repeating(self):
        out = sf.mistake_recurrence([{'topic': 'chem', 'date': '2026-12-24'},
                                     {'topic': 'chem', 'date': '2026-12-28'}], 7, '2026-12-30')
        self.assertEqual(out['topics'][0]['verdict'], 'repeating')
        self.assertEqual(out['repeating'], ['chem'])

    def test_spread_out_mistakes_are_clear(self):
        out = sf.mistake_recurrence([{'topic': 'phy', 'date': '2026-12-10'},
                                     {'topic': 'phy', 'date': '2026-12-28'}], 7, '2026-12-30')
        self.assertEqual(out['topics'][0]['verdict'], 'clear')

    def test_worst_first_ordering(self):
        out = sf.mistake_recurrence([{'topic': 'a', 'date': '2026-12-28'},
                                     {'topic': 'a', 'date': '2026-12-29'},
                                     {'topic': 'b', 'date': '2026-12-29'},
                                     {'topic': 'b', 'date': '2026-12-28'}], 7, '2026-12-30')
        self.assertEqual([r['topic'] for r in out['topics']][:2], ['a', 'b'])

    def test_bad_rows_and_empty(self):
        out = sf.mistake_recurrence([{'topic': 'x', 'date': 'nope'}, {'junk': 1}], 7, '2026-12-30')
        self.assertEqual(out['topics'], [])
        self.assertEqual(sf.mistake_recurrence([], 7, '2026-12-30')['repeating'], [])

    def test_bad_today_is_error(self):
        self.assertEqual(sf.mistake_recurrence([{'topic': 'x', 'date': '2026-12-28'}], 7, 'nope')['error'], 'bad today')


class TopicRust(unittest.TestCase):
    def test_stale_topic_flagged_with_idle_days(self):
        out = sf.topic_rust([{'topic': 'chem', 'date': '2026-12-20', 'verdict': 'worse'}], '2026-12-31')
        self.assertEqual(out['rusty'][0]['topic'], 'chem')
        self.assertEqual(out['rusty'][0]['idle_days'], 11)

    def test_fresh_topic_not_flagged(self):
        out = sf.topic_rust([{'topic': 'phy', 'date': '2026-12-30'}], '2026-12-31')
        self.assertEqual(out['rusty'], [])
        self.assertEqual(out['fresh'], 1)

    def test_worst_first_ordering(self):
        out = sf.topic_rust([{'topic': 'a', 'date': '2026-12-25', 'verdict': 'stuck'},
                             {'topic': 'b', 'date': '2026-12-25', 'verdict': 'worse'},
                             {'topic': 'c', 'date': '2026-12-20', 'verdict': 'improved'}], '2026-12-31')
        self.assertEqual([r['topic'] for r in out['rusty']], ['c', 'b', 'a'])

    def test_bad_rows_skipped(self):
        out = sf.topic_rust([{'topic': 'x', 'date': 'nope'}, {'junk': 1}], '2026-12-31')
        self.assertEqual(out['rusty'], [])

    def test_bad_today_is_error(self):
        self.assertEqual(sf.topic_rust([{'topic': 'x', 'date': '2026-12-01'}], 'nope')['error'], 'bad today')


class SectionStrategy(unittest.TestCase):
    def test_densest_first(self):
        out = sf.section_strategy([{'name': 'costly', 'marks': 30, 'minutes': 10},
                                   {'name': 'cheap', 'marks': 40, 'minutes': 10}], 20)
        self.assertEqual([p['name'] for p in out['plan']], ['cheap', 'costly'])

    def test_partial_section_when_clock_runs_out(self):
        out = sf.section_strategy([{'name': 'a', 'marks': 60, 'minutes': 10},
                                   {'name': 'b', 'marks': 30, 'minutes': 10}], 15)
        self.assertEqual(out['plan'][0]['name'], 'a')
        self.assertEqual(out['plan'][1]['name'], 'b')
        self.assertTrue(out['plan'][1]['partial'])
        self.assertEqual(out['plan'][1]['share'], 0.5)
        self.assertEqual(out['minutes_used'], 15.0)

    def test_skipped_sections_named(self):
        out = sf.section_strategy([{'name': 'a', 'marks': 60, 'minutes': 10},
                                   {'name': 'b', 'marks': 30, 'minutes': 10}], 8)
        self.assertTrue(out['plan'][0]['partial'])
        self.assertEqual(out['skipped'], [{'name': 'b', 'marks_forgone': 30.0}])

    def test_zero_minute_sections_ignored(self):
        out = sf.section_strategy([{'name': 'z', 'marks': 50, 'minutes': 0},
                                   {'name': 'w', 'marks': 20, 'minutes': 5}], 10)
        self.assertEqual([p['name'] for p in out['plan']], ['w'])

    def test_empty(self):
        out = sf.section_strategy([], 20)
        self.assertEqual(out, {'minutes_budget': 20.0, 'minutes_used': 0.0, 'plan': [], 'skipped': []})


class ScoreProjection(unittest.TestCase):
    def test_rising_trend_projects_higher(self):
        out = sf.score_projection([{'date': '2026-12-29', 'score': 100},
                                   {'date': '2026-12-30', 'score': 110}], '2027-01-01', '2026-12-30')
        self.assertEqual(out['trend'], 'up')
        self.assertEqual(out['exam_projection'], 130.0)

    def test_flat_trend_projects_the_mean(self):
        out = sf.score_projection([{'date': '2026-12-29', 'score': 150},
                                   {'date': '2026-12-30', 'score': 150},
                                   {'date': '2026-12-31', 'score': 150}], '2027-01-05', '2026-12-31')
        self.assertEqual(out['trend'], 'flat')
        self.assertEqual(out['exam_projection'], 150.0)

    def test_falling_trend(self):
        out = sf.score_projection([{'date': '2026-12-29', 'score': 180},
                                   {'date': '2026-12-30', 'score': 170}], '2027-01-01', '2026-12-30')
        self.assertEqual(out['trend'], 'down')

    def test_bad_rows_skipped_and_empty(self):
        out = sf.score_projection([{'date': 'nope', 'score': 10}, {'junk': 1}, 7], '2027-01-01', '2026-12-30')
        self.assertEqual(out['error'], 'no scores')
        self.assertEqual(sf.score_projection([], '2027-01-01', '2026-12-30')['n'], 0)

    def test_deterministic(self):
        a = sf.score_projection([{'date': '2026-12-29', 'score': 100},
                                 {'date': '2026-12-30', 'score': 110}], '2027-01-01', '2026-12-30')
        b = sf.score_projection([{'date': '2026-12-29', 'score': 100},
                                 {'date': '2026-12-30', 'score': 110}], '2027-01-01', '2026-12-30')
        self.assertEqual(a, b)


class ConfidenceCrosscheck(unittest.TestCase):
    def test_confident_but_worse_is_flagged(self):
        out = sf.confidence_crosscheck([{'topic': 'chem', 'confidence': 5, 'result': 'worse'}])
        self.assertEqual(out['overconfident'][0]['topic'], 'chem')
        self.assertEqual(out['overconfident'][0]['gap'], 4.0)

    def test_improved_topics_count_aligned(self):
        out = sf.confidence_crosscheck([{'topic': 'phy', 'confidence': 5, 'result': 'improved'}])
        self.assertEqual(out['overconfident'], [])
        self.assertEqual(out['aligned'], 1)

    def test_small_gap_not_flagged(self):
        out = sf.confidence_crosscheck([{'topic': 'math', 'confidence': 3, 'result': 'stuck'}])
        self.assertEqual(out['overconfident'], [])
        self.assertEqual(out['aligned'], 1)

    def test_biggest_gap_first(self):
        out = sf.confidence_crosscheck([{'topic': 'a', 'confidence': 4, 'result': 'worse'},
                                        {'topic': 'b', 'confidence': 5, 'result': 'worse'}])
        self.assertEqual([r['topic'] for r in out['overconfident']], ['b', 'a'])

    def test_bad_rows_and_empty(self):
        out = sf.confidence_crosscheck([{'topic': 'x', 'confidence': 5, 'result': 'meh'}, {'junk': 1}])
        self.assertEqual(out['overconfident'], [])
        self.assertEqual(sf.confidence_crosscheck([])['overconfident'], [])
