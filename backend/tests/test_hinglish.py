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
