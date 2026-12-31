import json
import unittest

from run import STACKS, TASKS, counts, request_for, structured_request, summarize, correction_request, frame, decode
from operations import BRIEFS, compile_plan


class TrialTest(unittest.TestCase):
    def test_usage_charges_both_sides_without_double_counting(self):
        data = {"prompt_eval_count": 34, "eval_count": 8, "prompt_eval_cached_count": 5}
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

    def test_structured_brief_and_capabilities(self):
        for task, brief in BRIEFS.items():
            for stack in STACKS:
                request = structured_request(stack, task)
                self.assertEqual(request["prompt"].splitlines()[0], brief)
                schema = request["format"]
                fields = schema["properties"] if schema["type"] == "object" else {"workflow": schema}
                options = {k: v["enum"][0] for k, v in fields.items()}
                plan = compile_plan(stack, task, TASKS[task][0], options)
                expected = {"workflow"} if stack == "vit" else {"list", *TASKS[task][0]}
                self.assertEqual(set(plan), expected)
                encoded = next(iter(options.values())) if len(options) == 1 else options
                self.assertEqual(decode(stack, task, json.dumps(encoded)), plan)
                with self.assertRaises(ValueError):
                    decode(stack, task, '"unknown"')
                with self.assertRaises(ValueError):
                    compile_plan(stack, task, TASKS[task][0], {})
                with self.assertRaises(ValueError):
                    compile_plan(stack, task, TASKS[task][0], dict.fromkeys(fields, "unspecified"))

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

    def test_archive_contains_all_user_text_and_role_markers(self):
        for stack in STACKS:
            request = structured_request(stack, "tickets")
            for candidate in (request, correction_request(request, "a prior plan", "read")):
                payload = frame(candidate)
                self.assertTrue(payload["raw"])
                self.assertIn(candidate["prompt"], payload["prompt"])
                self.assertEqual(payload["prompt"].count("<|im_start|>"), 2)
                self.assertTrue(payload["prompt"].endswith("<|im_start|>assistant\n"))
