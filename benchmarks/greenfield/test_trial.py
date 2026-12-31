import io
import tarfile
import unittest

from trial import BRIEFS, COMMON, STACKS, ask, pack, paths, START, NEXT, parse_sources


class Contract(unittest.TestCase):
    def test_equal_brief_budget_and_file_categories(self):
        for task, brief in BRIEFS.items():
            baseline = ask(task, STACKS[0], reasoning=False)
            for stack in STACKS:
                request = ask(task, stack, reasoning=False)
                self.assertTrue(request["prompt"].startswith(brief + "\n" + COMMON + "\n"))
                self.assertEqual(request["options"], baseline["options"])
                self.assertEqual(request["model"], baseline["model"])
                keys = [*paths(stack), "contract.js"]
                self.assertCountEqual(request["format"]["required"], keys)
                self.assertEqual(len(paths(stack)), 3)
                self.assertEqual(set(request["format"]["properties"]), set(keys))
                self.assertFalse(request["format"]["additionalProperties"])
                self.assertFalse(set(paths(stack)).intersection({**START, **NEXT}))

    def test_project_contains_only_requested_sources_and_wiring(self):
        for stack in STACKS:
            shell = NEXT if stack == "next" else START
            files = {path: "new source" for path in paths(stack)}
            with tarfile.open(fileobj=io.BytesIO(pack({**shell, **files}))) as archive:
                self.assertEqual(set(archive.getnames()), set(shell) | set(files))
                for path in files:
                    self.assertEqual(archive.extractfile(path).read(), b"new source")
            self.assertFalse(any("article" in s or "<form" in s or "CREATE TABLE" in s
                                 for s in shell.values()))

    def test_sql_repair_does_not_repeat_the_entire_application(self):
        for stack in STACKS:
            files = dict(zip(paths(stack), ["bad sql", "server source", "page source"]))
            repair = ask("social", stack, files, "psql:schema.sql:2: ERROR", reasoning=False)
            self.assertEqual(repair["format"]["required"], ["schema.sql"])
            self.assertIn("bad sql", repair["prompt"])
            self.assertNotIn("server source", repair["prompt"])
            self.assertNotIn("page source", repair["prompt"])

    def test_reasoning_is_metered_with_equal_budgets(self):
        for task in BRIEFS:
            base = ask(task, STACKS[0], reasoning=True)
            for stack in STACKS:
                request = ask(task, stack, reasoning=True)
                self.assertEqual(request["options"], base["options"])
                self.assertTrue(request["think"])
                self.assertNotIn("format", request)
                self.assertIn(BRIEFS[task], request["prompt"])

    def test_fenced_files_are_complete_and_unique(self):
        block = "@@ schema.sql\n```sql\nselect 1;\n```\n"
        self.assertEqual(parse_sources(block, True), {"schema.sql":"select 1;\n"})
        with self.assertRaises(ValueError):
            parse_sources(block + block, True)
        with self.assertRaises(ValueError):
            parse_sources(block[:-5], True)


class ReplayInputs(unittest.TestCase):
    def test_public_and_private_modules_cannot_replace_the_host(self):
        import json
        from replay import unpack
        compact = dict.fromkeys(["fields.js", "rules.js", "view.jsx"], "source")
        self.assertEqual(unpack(json.dumps(compact), "vit", True, True), compact)
        for key in ["schema.sql", "../host.js", "api.js", "host.js"]:
            with self.assertRaises(ValueError):
                unpack(json.dumps({**compact, key: "code"}), "vit", True, True)
        with self.assertRaises(ValueError):
            unpack(json.dumps(compact), "next", True, True)
        for stack in STACKS:
            regular = dict.fromkeys(paths(stack) + ["contract.js"], "source")
            self.assertEqual(unpack(json.dumps(regular), stack, True), regular)
            with self.assertRaises(ValueError):
                unpack(json.dumps(regular), stack)

    def test_compact_inference_uses_the_same_briefs_and_budgets(self):
        for task in BRIEFS:
            base = ask(task, "tan", reasoning=False)
            req = ask(task, "vit", reasoning=False, compact=True)
            self.assertTrue(req["prompt"].startswith(BRIEFS[task] + "\n"))
            self.assertEqual(req["format"]["required"], ["fields.js", "rules.js", "view.jsx"])
            for key in ["model", "options", "think", "keep_alive"]:
                self.assertEqual(req[key], base[key])
            repair = ask(task, "vit", {"rules.js": "bad"}, "oops", reasoning=False, compact=True)
            self.assertIn("bad", repair["prompt"])
            self.assertNotIn("required", repair["format"])



class ScoreChecks(unittest.TestCase):
    def test_only_complete_matched_runs_receive_a_savings_score(self):
        import contextlib
        import io
        import json
        import tempfile
        from pathlib import Path
        from unittest.mock import patch
        import trial

        with tempfile.TemporaryDirectory() as tmp, patch.object(trial, "OUT", Path(tmp)), \
                patch.object(trial, "REASONING", False), \
                patch.dict(trial.os.environ, {"TRIAL_MODE": "records", "GITHUB_STEP_SUMMARY": ""}):
            def write(complete):
                for task in BRIEFS:
                    for stack in STACKS:
                        file = Path(tmp)/task/(task+"-"+stack+".json")
                        file.parent.mkdir(exist_ok=True)
                        vit = stack == "vit"
                        # Count rejected attempts on every stack.
                        calls = [dict(input=5, output=5, reasoning=False, passed=False),
                                 dict(input=10, output=10 if vit else 80, reasoning=False,
                                      passed=complete or task != "social" or not vit)]
                        file.write_text(json.dumps(dict(task=task, stack=stack, attempts=calls,
                                                        compact=vit, digest=trial.REV)))

            write(False)
            with contextlib.redirect_stdout(io.StringIO()) as out:
                trial.report()
            self.assertIn("Unranked", out.getvalue())
            self.assertNotIn("Target met", out.getvalue())
            write(True)
            with contextlib.redirect_stdout(io.StringIO()) as out:
                trial.report()
            self.assertIn("vit | 5/5 | 75 | 75 | 150", out.getvalue())
            self.assertIn("70.00%", out.getvalue())
            self.assertIn("Target met: True", out.getvalue())
            with patch.dict(trial.os.environ, {"TRIAL_MODE": "json"}):
                with self.assertRaisesRegex(ValueError, "mixed interfaces"):
                    trial.report()

    def test_authored_counts_require_all_applications(self):
        import json
        from pathlib import Path
        from compare import summarize

        folder = Path(__file__).parent / "results"
        archive = json.loads((folder/"record-sources.json").read_text())
        results = {key: run["rows"] for key, run in archive["variants"].items()}
        summary = summarize(results)
        for key, rows in results.items():
            total = sum(sum(r["tokens"]) for r in rows)
            self.assertEqual(total, archive["variants"][key]["sources"])
            self.assertIn(f"{key} | 5 | {total} |", summary)
        results["vit"][0]["passed"] = False
        with self.assertRaisesRegex(ValueError, "Incomplete E2E"):
            summarize(results)

    def test_metered_record_attempts_include_all_retries(self):
        import json
        from pathlib import Path
        from trial import REV

        folder = Path(__file__).parent / "results"
        data = json.loads((folder/"records.json").read_text())
        self.assertEqual(data["digest"], REV)
        self.assertFalse(data["ranked"])
        calls = data["attempts"]
        totals = data["totals"]["vit"]
        self.assertEqual(totals["calls"], len(calls))
        for key in ["input", "output", "model_ms", "test_ms"]:
            self.assertEqual(totals[key], sum(c.get(key, 0) for c in calls))
        self.assertEqual(totals["total"], totals["input"] + totals["output"])
        self.assertEqual({c["task"] for c in calls}, set(BRIEFS))
        self.assertTrue(all(c["stack"] == "vit" and c["cached"] == 0 for c in calls))
        for task in BRIEFS:
            attempts = [c for c in calls if c["task"] == task]
            self.assertEqual([r["attempt"] for r in attempts], [1] if attempts[0]["passed"] else [1, 2])
        self.assertEqual(totals["passed"], sum(c["passed"] for c in calls))

    def test_short_guide_mentions_data_shape_on_repair(self):
        base = ask("booking", "vit", reasoning=False, compact=True)
        args = dict(reasoning=False, compact=True, guided=True)
        request = ask("booking", "vit", **args)
        self.assertEqual(request["options"], base["options"])
        self.assertIn(BRIEFS["booking"], request["prompt"])
        error = "BENCH_FAILED_STEP=read"
        fix = ask("booking", "vit", {"fields.js": "export default {}"}, error, **args)
        self.assertIn("must export default [fields,commands]", fix["prompt"])
        fix = ask("booking", "vit", {"fields.js": "export default [{},{}]"},
                  "BENCH_CLIENT_ERROR=Invalid field\n" + error, **args)
        self.assertIn("Invalid field", fix["prompt"])
