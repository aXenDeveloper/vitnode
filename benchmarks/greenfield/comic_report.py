"""Totals are meaningful only after independent verification and complete E2E."""
from pathlib import Path
import json
import os
import sys

from trial import MODEL, REV

VARIANTS = ("next","tan","vit","short")


def summarize(results, mode):
    if mode not in ("metered","independent"):
        raise ValueError("Invalid run type")
    if len(results) != len(VARIANTS) or {r["stack"] for r in results} != set(VARIANTS):
        raise ValueError("Incomplete matrix")
    measured = mode == "metered"
    scores = {}
    valid = {}
    lines = ["## Comic blog with one million posts", "",
             "Full generation counters" if measured else "Authored source only (o200k_base)", "",
             "Stack | Verified posts | E2E | Tokens | Input | Output | Inference seconds | GET p95 ms",
             "--- | ---: | --- | ---: | ---: | ---: | ---: | ---:"]
    for stack in VARIANTS:
        row = next(r for r in results if r["stack"] == stack)
        if row["mode"] != mode:
            raise ValueError("Mixed scoring modes")
        ok = valid[stack] = row["passed"] is True and row["verified_posts"] == 1000000
        usage = row.get("usage")
        if measured:
            if (not usage or usage["model"] != MODEL or usage["digest"].removeprefix("sha256:") != REV
                    or usage["cached"] or usage["stack"] != stack or usage["sha256"] != row["sha256"]
                    or min(usage["input"],usage["output"]) <= 0
                    or usage["total"] != usage["input"] + usage["output"]):
                raise ValueError("Invalid usage")
            scores[stack] = usage["total"]
            details = f"{usage['input']} | {usage['output']} | {usage['model_ms']/1000:.1f}"
        else:
            if usage or len(row["source_tokens"]) != 3 or min(row["source_tokens"].values()) <= 0:
                raise ValueError("Invalid source measurement")
            scores[stack] = sum(row["source_tokens"].values())
            details = "— | — | —"
        p95 = row.get("http",{}).get("p95_ms","—")
        status = "pass" if ok else "fail"
        lines.append(f"{stack} | {row['verified_posts']} | {status} | {scores[stack]} | {details} | {p95}")
    base = min(scores["next"], scores["tan"])
    lines.append("")
    for variant in ["vit","short"]:
        if all(valid[k] for k in ("next","tan",variant)):
            value = 1 - scores[variant] / base
            lines.append(f"- {variant} reduction against the smaller control is {value:.2%}.")
        else:
            lines.append(f"- {variant} unranked. A required journey failed.")
    return "\n".join(lines)


def main(root, mode):
    prefix = "measured" if mode == "metered" else "independent"
    rows = [json.loads(p.read_text()) for p in Path(root).glob(f"{prefix}-*/score.json")]
    summary = summarize(rows,mode)
    print(summary)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"],"a") as out:
            print(summary,file=out)


if __name__ == "__main__":
    main(*sys.argv[1:])
