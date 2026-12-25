"""Tests for the Hinglish lexicon (keyless)."""

import unittest

from app import hinglish as hl


class HinglishLexicon(unittest.TestCase):
    def test_canonize_swaps_known_words(self):
        self.assertEqual(hl.canonize("ye theorem samajh nahi aaya"),
                         "this theorem I did not understand")

    def test_canonize_keeps_unknown_english(self):
        self.assertEqual(hl.canonize("derive lens formula"), "derive lens formula")

    def test_canonize_empty(self):
        self.assertEqual(hl.canonize(""), "")
        self.assertEqual(hl.canonize("   "), "")

    def test_canonize_multiword_phrase(self):
        self.assertEqual(hl.canonize("phir se batao"), "again tell me")

    def test_gloss_finds_words_and_phrases(self):
        g = hl.gloss("sawaal mushkil hai, phir se samajh nahi aaya")
        words = {h["hinglish"] for h in g}
        self.assertIn("sawaal", words)
        self.assertIn("phir se", words)
        self.assertTrue(all(h["devanagari"] for h in g))

    def test_gloss_empty(self):
        self.assertEqual(hl.gloss(""), [])
        self.assertEqual(hl.gloss("plain english only"), [])

    def test_explain_hinglish_levels(self):
        out = hl.explain_hinglish("optics")
        self.assertEqual(len(out["levels"]), 3)
        self.assertIn("optics", out["lines"][0])
        self.assertEqual([lv["level"] for lv in out["levels"]], ["L1 minta", "L2 Formal", "L3 Exam"])

    def test_explain_hinglish_empty(self):
        self.assertEqual(hl.explain_hinglish("")["lines"], [])

    def test_is_hinglish_markers(self):
        self.assertTrue(hl.is_hinglish("ye samajh nahi aaya"))
        self.assertFalse(hl.is_hinglish("derive lens formula"))
        self.assertTrue(hl.is_hinglish("यह समझ नहीं आया"))


if __name__ == "__main__":
    unittest.main()


from app.hinglish import hinglishify, is_hinglish, lexicon

MOCK_LINE = "Namaste! Aaj ke 5 minute, chalo shuru karein."


def test_word_swap_with_case():
    out = hinglishify("Remember the answer.")
    assert "Yaad rakho" in out
    assert "jawaab" in out


def test_phrase_wins_over_words():
    out = hinglishify("Let's start with question 1")
    assert out.startswith("Chalo shuru karein")
    assert "sawaal 1" in out


def test_mock_line_is_idempotent():
    assert hinglishify(MOCK_LINE) == MOCK_LINE


def test_idempotent_on_output():
    once = hinglishify("Remember question 3. Do not forget the answer.")
    assert hinglishify(once) == once


def test_noop_and_empty():
    assert hinglishify("") == ""
    assert hinglishify("Chapter 3 derivative rules") == "Chapter 3 derivative rules"


def test_is_hinglish():
    assert is_hinglish(MOCK_LINE)
    assert not is_hinglish("This is plain English narration text.")
    assert not is_hinglish("")


def test_lexicon_roundtrip():
    lex = lexicon()
    assert "sawaal" in lex["words"].values()
    assert any("chalo" in r for _, r in lex["phrases"])


class UnifiedMarkers(unittest.TestCase):
    def test_marker_union_covers_voice_set(self):
        self.assertTrue(hl.is_hinglish("yaar ye Kc wala formula samajh nahi aaya"))
        self.assertTrue(hl.is_hinglish("kya chal raha hai bata"))
        self.assertFalse(hl.is_hinglish("what is the equilibrium constant"))
