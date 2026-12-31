import json
import unittest
from unittest.mock import patch

from comic_generate import names, request
from comic_replay import project, sources
from comic_report import summarize, VARIANTS
from trial import MODEL, REV


class ComicProtocol(unittest.TestCase):
    def test_equal_brief_budget_and_isolation(self):
        base = request("next")
        self.assertTrue(base["prompt"].startswith("Stwórz mi bloga dla komiksów"))
        for stack in VARIANTS:
            req = request(stack)
            self.assertEqual(req["prompt"].rsplit("\n", 1)[0], base["prompt"].rsplit("\n", 1)[0])
            self.assertEqual(req["options"], base["options"])
            self.assertEqual(req["model"], base["model"])
            self.assertFalse(req["think"])
            self.assertIn("under 1800 code tokens", req["prompt"])
            self.assertNotIn("tokens", req["prompt"].rsplit("\n", 1)[-1])
            self.assertEqual(req["options"]["num_predict"],4608)
            files = dict.fromkeys(names(stack),"test")
            self.assertEqual(sources(stack,json.dumps(files)),files)
            for path in ["../host.js", "host.js", "benchmark-seed.sql"]:
                with self.assertRaises(ValueError):
                    sources(stack,json.dumps({**files,path:"x"}))
            with patch("comic_replay.make_schema",return_value={}):
                app = project(stack,files)
            if stack != "next":
                self.assertIn(".search",app["src/routes/api.bench.ts"])
            self.assertNotIn("reactions",app["host.js"])
            self.assertNotIn("<article",app["host.js"])

    def test_derived_tables_only_change_the_short_api_reference(self):
        with patch.dict("os.environ",{"COMIC_SCHEMA":"explicit"}):
            explicit = {s:request(s) for s in VARIANTS}
        with patch.dict("os.environ",{"COMIC_SCHEMA":"derived"}):
            for s in VARIANTS:
                actual = request(s)
                if s == "short":
                    self.assertIn("field inference",actual["prompt"])
                    self.assertEqual(explicit[s]["prompt"].rsplit("\n",1)[0],actual["prompt"].rsplit("\n",1)[0])
                    self.assertEqual(explicit[s]["options"],actual["options"])
                else:
                    self.assertEqual(actual,explicit[s])

    def test_rank_only_successful_million_row_runs(self):
        rows = [dict(stack=s,mode="metered",verified_posts=1000000,passed=True,sha256="test",
                     usage=dict(model=MODEL,digest=REV,input=1,output=n,total=1+n,cached=0,
                                model_ms=1000,stack=s,sha256="test"))
                for s,n in zip(VARIANTS,[10,9,7,2])]
        self.assertIn("70.00%",summarize(rows,"metered"))
        rows[1]["verified_posts"]=0
        self.assertNotIn("70.00%",summarize(rows,"metered"))
        rows[1]["verified_posts"]=1000000
        rows[0]["passed"]=False
        self.assertNotIn("70.00%",summarize(rows,"metered"))
        rows[0]["usage"]["output"]=0
        with self.assertRaises(ValueError):
            summarize(rows,"metered")
        with self.assertRaises(ValueError):
            summarize(rows[:-1],"metered")
