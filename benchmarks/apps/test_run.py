import unittest

from run import STACKS, TASKS, counts, request_for


class TrialTest(unittest.TestCase):
    def test_usage_charges_both_sides_without_double_counting(self):
        data = {"prompt_eval_count": 34, "eval_count": 8, "prompt_eval_count_cached": 5}
        self.assertEqual(counts(data)["total"], 42)
        for bad in [None, -1, 0, "4", True]:
            with self.assertRaises(ValueError):
                counts({**data, "eval_count": bad})

    def test_only_capability_card_and_platform_vary(self):
        for task in TASKS:
            requests = [request_for(stack, task) for stack in STACKS]
            self.assertEqual(len({r["prompt"].split("\n", 1)[1] for r in requests}), 1)
            self.assertEqual(len({r["model"] for r in requests}), 1)
            self.assertTrue(all(r["options"] == requests[0]["options"] for r in requests))
            self.assertTrue(all(r["keep_alive"] == 0 for r in requests))
