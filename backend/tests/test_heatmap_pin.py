"""Pin tests for build_heatmap: the demo-store output and the risk formula must not drift silently.

Follows the 03:30/05:10 read-only heatmap consistency checks: same demo stores (Thermodynamics 2
mistakes, Kinematics 1 mistake, 2 overdue Optics SRS cards) must always yield
{Kinematics: 1.0, Optics: 4.0, Thermodynamics: 2.0}, and risk(topic) = mistakes(topic)
+ overdue_penalty * overdue(topic).
"""
import tempfile
import unittest
from pathlib import Path

from app import sarvam_features as sf


def _store():
    return sf.Store(Path(tempfile.mkdtemp()) / "meadow.json")


def _demo_stores():
    diary = sf.MistakeDiary(_store())
    diary.add("Thermodynamics", "q-t1", "a", "b")
    diary.add("Thermodynamics", "q-t2", "c", "d")
    diary.add("Kinematics", "q-k1", "e", "f")
    srs = sf.SRS(_store())
    srs.add("Optics", "q-o1", "ans1")
    srs.add("Optics", "q-o2", "ans2")
    return diary, srs


class HeatmapPin(unittest.TestCase):
    def test_demo_store_output_pinned(self):
        diary, srs = _demo_stores()
        self.assertEqual(
            sf.build_heatmap(diary, srs),
            {"Kinematics": 1.0, "Optics": 4.0, "Thermodynamics": 2.0},
        )

    def test_risk_formula_property(self):
        diary = sf.MistakeDiary(_store())
        diary.add("Kinematics", "q-k1", "a", "b")
        srs = sf.SRS(_store())
        for i in range(3):
            srs.add("Optics", "q-o%d" % i, "ans")
        heatmap = sf.build_heatmap(diary, srs)
        self.assertEqual(heatmap, {"Kinematics": 1.0, "Optics": 6.0})
        for topic, risk in heatmap.items():
            self.assertEqual(
                risk,
                round(len(diary.entries(topic)) + 2.0 * sum(
                    1 for c in srs.all_cards().values()
                    if c["topic"] == topic and c["due"] <= sf._now()
                ), 1),
            )

    def test_custom_penalty_and_topic_union(self):
        diary, srs = _demo_stores()
        diary.add("Waves", "q-w1", "a", "b")
        self.assertEqual(
            sf.build_heatmap(diary, srs, overdue_penalty=1.0),
            {"Kinematics": 1.0, "Optics": 2.0, "Thermodynamics": 2.0, "Waves": 1.0},
        )


if __name__ == "__main__":
    unittest.main()
