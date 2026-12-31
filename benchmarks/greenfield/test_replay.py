import json
import unittest

from replay import unpack
from trial import paths, STACKS


class ReplayContract(unittest.TestCase):
    def test_limit_generated_outputs_to_source_files(self):
        for stack in STACKS:
            files = {path: "source" for path in paths(stack)}
            self.assertEqual(unpack(json.dumps(files), stack), files)
            for unsafe in [{}, {"../file": "x"}, {**files, "package.json": "{}"},
                           {**files, "schema.sql": None}, {**files, "schema.sql": ""}]:
                with self.assertRaises(ValueError):
                    unpack(json.dumps(unsafe), stack)
