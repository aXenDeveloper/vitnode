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
