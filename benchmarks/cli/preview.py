"""Count real CLI transcripts. No model or external inference service is used."""
import json
import os
from pathlib import Path

import tiktoken

codec = tiktoken.get_encoding("o200k_base")
folder = Path(os.environ["VITNODE_PREVIEW_BENCH_DIR"])
total = [0, 0]
report = ["## Generator preview tokens (o200k_base)", "",
          "Resource | Full preview | Summary | Reduction", "---|---:|---:|---:"]


def count(value):
    return len(codec.encode_ordinary(value))


def row(label, full, short):
    report.append(f"{label} | {full} | {short} | {1 - short / full:.2%}")


for scenario in ["admin", "list", "details", "crud", "moderated"]:
    data = json.loads((folder / f"{scenario}.json").read_text())
    sizes = [
        count(data["spec"]) + count(f"vitnode generate --from app.yaml --{flag} --plain")
        + count(data[key]) for key, flag in [("diff", "dry-run"), ("summary", "summary")]
    ]
    total = [a + b for a, b in zip(total, sizes)]
    row(scenario, *sizes)
row("Total", *total)
report += ["", "Each column counts the same spec, its command and captured terminal output.",
           "Review the full diff before applying a change. These counts exclude model requests and code review."]
print("\n".join(report))
if os.getenv("GITHUB_STEP_SUMMARY"):
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
        print("\n".join(report), file=out)
if total[1] * 2 > total[0]:
    raise SystemExit("Preview no longer saves 50% of transcript tokens.")
