import unittest

from run import STACKS, TASKS, counts, request_for, structured_request, summarize, correction_request
from operations import BRIEFS, compile_plan


class TrialTest(unittest.TestCase):
    def test_usage_charges_both_sides_without_double_counting(self):
        data = {"prompt_eval_count": 34, "eval_count": 8, "prompt_eval_cached_count": 5}
        self.assertEqual(counts(data)["total"], 42)
        for bad in [None, -1, 0, "4", True]:
            with self.assertRaises(ValueError):
                counts({**data, "eval_count": bad})

    def test_only_platform_name_varies(self):
        for task in TASKS:
            requests = [request_for(stack, task) for stack in STACKS]
            self.assertEqual(len({r["prompt"].split("\n", 1)[1] for r in requests}), 1)
            self.assertTrue(all(r["format"] == requests[0]["format"] for r in requests))
            self.assertEqual(len({r["model"] for r in requests}), 1)
            self.assertTrue(all(r["options"] == requests[0]["options"] for r in requests))
            self.assertTrue(all(r["keep_alive"] == 0 for r in requests))

    def test_structured_brief_and_capabilities(self):
        for task, brief in BRIEFS.items():
            baseline = structured_request(STACKS[0], task)
            for stack in STACKS:
                request = structured_request(stack, task)
                self.assertEqual(request["prompt"].splitlines()[0], brief)
                self.assertEqual(request["format"], baseline["format"])
                self.assertEqual(request["prompt"].splitlines()[2:], baseline["prompt"].splitlines()[2:])
                fields = request["format"]["properties"]
                options = {k: v["enum"][0] for k, v in fields.items()}
                plan = compile_plan(task, TASKS[task][0], options)
                expected = {"list", *TASKS[task][0]}
                self.assertEqual(set(plan), expected)
                with self.assertRaises(ValueError):
                    compile_plan(task, TASKS[task][0], {})
                with self.assertRaises(ValueError):
                    compile_plan(task, TASKS[task][0], dict.fromkeys(fields, "unspecified"))

    def test_usage_includes_failed_attempt_and_full_feedback(self):
        request = structured_request("tan", "booking")
        after = correction_request(request, "previous plan", "add")
        self.assertIn(request["prompt"], after["prompt"])
        self.assertIn("previous plan", after["prompt"])
        self.assertIn("Browser failed at add", after["prompt"])
        first = {"input": 70, "output": 20, "total": 90, "generation_ms": 8, "ms": 2, "pass": False}
        second = {**first, "input": 100, "total": 120, "pass": True}
        row = summarize("booking", "tan", "structured", "digest", [first, second])
        self.assertTrue(row["pass"])
        self.assertEqual(row["total"], 210)
        self.assertEqual(row["generation_ms"] + row["ms"], 20)
        self.assertFalse(row["attempts"][0]["pass"])
