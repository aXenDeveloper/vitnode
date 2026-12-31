import unittest
from unittest.mock import patch

from product_generate import files, request, SPEC
from product_replay import project, SEEDS
from product_report import scores, summary, TASKS, STACKS
from trial import MODEL, REV


class ProductBenchmark(unittest.TestCase):
    def test_same_brief_and_settings(self):
        self.assertEqual(set(TASKS), {"shop","forum","membership","salon"})
        self.assertEqual(set(TASKS),set(SEEDS))
        self.assertEqual(set(STACKS),set(SPEC["stacks"]))
        reference = request("shop","next")
        for task in TASKS:
            for stack in STACKS:
                req = request(task,stack)
                self.assertEqual(req["prompt"].rsplit("\n",1)[0], SPEC["tasks"][task]+"\n"+SPEC["common"])
                self.assertEqual(req["options"],reference["options"])
                self.assertEqual(req["model"],reference["model"])
                self.assertFalse(req["think"])
                self.assertEqual(set(req["format"]["required"]),set(files(stack)))
                source = dict.fromkeys(files(stack),"example")
                app = project(stack,task,source)
                self.assertIn("generate_series(1,1000000)",app["benchmark-seed.sql"])
                for key in ["host.js","benchmark-seed.sql","../inject.js"]:
                    with self.assertRaises(ValueError):
                        project(stack,task,{**source,key:"x"})
                self.assertNotIn("<article",app["host.js"])
                self.assertNotIn(SEEDS[task][0],app["host.js"])

    def test_no_ranking_for_broken_or_partial_trials(self):
        rows = [dict(stack=s,task=t,mode="metered",verified_rows=1000000,passed=True,sha256="test",
                     http={"requests":12},usage=dict(model=MODEL,digest=REV,input=1,output=n,total=1+n,
                     cached=0,model_ms=1000,stack=s,task=t,sha256="test"))
                for t in TASKS for s,n in zip(STACKS,[10,9,7,2,2])]
        self.assertIn("70.00%",summary(rows,"metered"))
        rows[0]["verified_rows"]=0
        with self.assertRaises(ValueError):
            scores(rows,"metered")
        rows[0]["passed"]=False
        self.assertIn("unranked",summary(rows,"metered").split("All |")[1])
        for batch in [rows[:-1],rows+[rows[0]]]:
            with self.assertRaises(ValueError):
                scores(batch,"metered")
        for key,value in [("cached",1),("sha256","different"),("total",0),("model_ms",0)]:
            with patch.dict(rows[0]["usage"],{key:value}),self.assertRaises(ValueError):
                scores(rows,"metered")

    def test_archived_runs_and_elapsed_clocks(self):
        import json
        from pathlib import Path
        report = json.loads(Path(__file__).with_name("product-results.json").read_text())
        self.assertEqual(set(report["clocks"]),set(STACKS))
        for name,mode in [("first","independent"),("timed","independent"),("model","metered")]:
            rows = report[name]
            scores(rows,mode)
            for row in rows:
                self.assertRegex(row["sha256"],r"^[a-f0-9]{64}$")
                self.assertGreater(row["job"],0)
                if not row["passed"]:
                    self.assertTrue(row["checkpoint"])
                else:
                    self.assertGreater(row["test_ms"],0)
                    self.assertGreaterEqual(row["http"]["max_ms"],row["http"]["p50_ms"])
        for stack,clock in report["clocks"].items():
            self.assertRegex(clock["sha"],r"^[a-f0-9]{40}$")
            self.assertGreater(clock["finish"],clock["start"])
            self.assertEqual(clock["finish"] - clock["start"],clock["elapsed_ms"])
            runs = [r for r in report["model"] if r["stack"]==stack]
            self.assertEqual(len({r["generation_job"] for r in runs}),len(TASKS))
            for field in ("input","output","total","model_ms"):
                self.assertEqual(sum(r["usage"][field] for r in runs),report["totals"][stack][field])

    def test_table_action_replays(self):
        import json
        from pathlib import Path
        report = json.loads(Path(__file__).with_name("table-results.json").read_text())
        self.assertEqual(set(report["batches"]), {"initial","repeat","short"})
        seen = set()
        for batch, stacks in report["batches"].items():
            expected = {"compact"} if batch=="short" else {"next","tan","lean","compact"}
            self.assertEqual(set(stacks), expected)
            for key, group in stacks.items():
                self.assertEqual(group["elapsed_ms"], group["finish"] - group["start"])
                self.assertGreater(group["elapsed_ms"], 0)
                self.assertGreater(group["brief"], 0)
                self.assertEqual(len(group["rows"]), len(TASKS))
                self.assertEqual({row["task"] for row in group["rows"]}, set(TASKS))
                total = backend = 0
                for row in group["rows"]:
                    self.assertEqual(row["stack"], key)
                    self.assertEqual(row["mode"],"independent")
                    self.assertNotIn("usage",row)
                    self.assertRegex(row["sha256"],r"^[a-f0-9]{64}$")
                    seen.add(row["job"])
                    if row["passed"]:
                        self.assertEqual(row["verified_rows"],1000000)
                        self.assertEqual(row["http"]["requests"],12)
                    else:
                        self.assertTrue(row["checkpoint"])
                    counts = row["source_tokens"]
                    self.assertEqual(set(counts), set(files("lean" if key=="compact" else key)))
                    self.assertGreater(min(counts.values()),0)
                    total += sum(counts.values())
                    backend += counts["app/api/bench/route.js" if key=="next" else "api.js"]
                self.assertEqual(total,group["total"])
                self.assertEqual(backend,group["api"])
        self.assertEqual(len(seen),9)
