"""Compare complete E2E replays. The only counted units here are authored source tokens."""
from pathlib import Path
import json
import os
import sys

from trial import BRIEFS

VARIANTS = ("next", "tan", "vit", "compact", "refined", "brief")


def summarize(results):
    if set(results) != set(VARIANTS):
        raise ValueError("Missing or unexpected variants")
    totals = {}
    lines = ["## Authored source only (o200k_base)", "",
             "Variant | Passed | Authored | Generated wiring | E2E seconds | Reduction vs smaller control",
             "--- | ---: | ---: | ---: | ---: | ---:"]
    for variant in VARIANTS:
        rows = results[variant]
        if len(rows) != len(BRIEFS) or {r["task"] for r in rows} != set(BRIEFS):
            raise ValueError("Missing or duplicate projects")
        expected = 4 if variant in ("next", "tan", "vit") else 3
        for row in rows:
            if row["variant"] != variant or row["passed"] is not True:
                raise ValueError("Incomplete E2E results")
            if len(row["tokens"]) != expected or any(type(n) is not int or n <= 0 for n in row["tokens"]):
                raise ValueError("Invalid source counts")
        authored = totals[variant] = sum(sum(r["tokens"]) for r in rows)
        generated = sum(r["generated"] for r in rows)
        seconds = sum(r["test_ms"] for r in rows) / 1000
        reduction = "—"
        if variant not in ("next", "tan"):
            reduction = f"{1 - authored/min(totals['next'], totals['tan']):.2%}"
        lines.append(f"{variant} | {len(rows)} | {authored} | {generated} | {seconds:.1f} | {reduction}")
    lines.extend(["", "Source sizes exclude prompts, reasoning, tool calls and repairs. "
                  "Refined is a manual edit. Brief is a separate generation with extra instructions. "
                  "The timings include database and application startup, plus Playwright."])
    return "\n".join(lines)


def main(root):
    results = {
        variant: [json.loads(p.read_text()) for p in (Path(root)/("records-"+variant)).glob("*/result.json")]
        for variant in VARIANTS
    }
    summary = summarize(results)
    print(summary)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
            print(summary, file=out)


if __name__ == "__main__":
    main(sys.argv[1])
