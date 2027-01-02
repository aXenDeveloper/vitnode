"""Measure CLI output only. No prompts, model requests or application code."""
import json
import os
from pathlib import Path
import subprocess

import tiktoken

codec = tiktoken.get_encoding("o200k_base")
cli = Path("packages/api/cli.mjs").resolve()


def read(*flags):
    text = subprocess.check_output(
        ["node", str(cli), "context", "--json", *flags],
        cwd="apps/api", text=True, timeout=30,
    )
    response = json.loads(text)
    if not response["ok"]:
        raise ValueError("context failed")
    return response["data"], len(codec.encode_ordinary(text))


full, baseline = read()
compact, size = read("--compact")
for key in ["paths", "mode", "runtime", "ambiguous"]:
    if full[key] != compact[key]:
        raise ValueError(f"Different {key} in compact context")
if compact["plugins"] != [{k: p[k] for k in ("id", "registered")} for p in full["plugins"]]:
    raise ValueError("Different plugin registrations")
report = f"""## Project context (o200k_base)

Full JSON | Compact JSON | Reduction
---: | ---: | ---:
{baseline} | {size} | {1 - size / baseline:.2%}

Only the output of the two context commands in apps/api is counted.
"""
print(report)
if os.getenv("GITHUB_STEP_SUMMARY"):
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
        print(report, file=out)
if size >= baseline:
    raise SystemExit("Compact context must be smaller than full output.")
