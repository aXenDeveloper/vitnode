"""Recalculate the archived measurements from the individual call records."""
import json
from pathlib import Path
import unittest

from trial import BRIEFS, STACKS, MODEL, REV


class ArchivedMeasurements(unittest.TestCase):
    def test_usage_and_acceptance(self):
        for path in (Path(__file__).parent / "results").glob("*.json"):
            if path.stem == "record-sources":
                # Source replays have no inference counters. ScoreChecks verifies each row.
                continue
            self.assertIn(path.stem, {"json", "reasoning", "records", "brief"})
            report = json.loads(path.read_text())
            stacks = ["vit"] if path.stem in {"records", "brief"} else STACKS
            self.assertEqual(report["mode"], path.stem)
            self.assertEqual((report["model"], report["digest"]), (MODEL, REV))
            valid = stacks == STACKS
            records = report["attempts"]
            self.assertEqual({(r["stack"], r["task"]) for r in records},
                             {(s, t) for s in stacks for t in BRIEFS})
            for stack in stacks:
                group = [r for r in records if r["stack"] == stack]
                total = report["totals"][stack]
                for key in ["input", "output", "model_ms", "test_ms", "passed"]:
                    self.assertEqual(total[key], sum(r.get(key, 0) for r in group))
                self.assertEqual(total["calls"], len(group))
                self.assertEqual(total["total"], total["input"] + total["output"])
                for task in BRIEFS:
                    calls = [r for r in group if r["task"] == task]
                    self.assertEqual([r["attempt"] for r in calls], [1] if calls[0]["passed"] else [1, 2])
                    self.assertEqual(len({r["job"] for r in calls}), 1)
                    self.assertTrue(all(r["input"] > 0 and r["output"] > 0 and r["cached"] == 0 for r in calls))
                    valid &= calls[-1]["passed"]
            self.assertEqual(report["ranked"], valid)
