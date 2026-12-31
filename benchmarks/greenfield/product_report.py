"""Rank only complete journeys, even if a measurement job itself succeeded."""
from pathlib import Path
import json
import os
import sys

from product_generate import SPEC, files, request
from product_replay import check_usage

TASKS = tuple(SPEC["tasks"])
STACKS = ("next", "tan", "vit", "fast", "lean")


def scores(rows, mode):
    if mode not in ("metered","independent"):
        raise ValueError("Invalid mode")
    matrix = {}
    for row in rows:
        key = (row["task"],row["stack"])
        task,stack = key
        if key in matrix or row["mode"] != mode or task not in TASKS or stack not in STACKS:
            raise ValueError("Mixed or repeated submission")
        if row["passed"] is True and (row["verified_rows"] != 1000000 or row.get("http",{}).get("requests")!=12):
            raise ValueError("Missing database or HTTP verification")
        if mode == "metered":
            usage = row["usage"]
            check_usage(row,usage)
            if usage["output"]>request(task,stack)["options"]["num_predict"]:
                raise ValueError("Output exceeds budget")
            count = usage["total"]
        else:
            tokens = row["source_tokens"]
            if row.get("usage") or set(tokens)!=set(files(stack)) or min(tokens.values())<=0:
                raise ValueError("Incomplete authored source measurement")
            count = sum(tokens.values())
        matrix[key] = (count, row["passed"] is True)
    if len(matrix) != len(TASKS)*len(STACKS):
        raise ValueError("Incomplete matrix")
    return matrix


def summary(rows, mode):
    matrix = scores(rows,mode)
    lines = ["## Product generation", "",
             "Input plus output from the model" if mode=="metered" else "Authored code only (o200k_base)",
             "", "Task | Next | TanStack | VitNode JSON | VitNode actions | Actions + helpers | Helper reduction vs smaller control",
             "--- | ---: | ---: | ---: | ---: | ---: | ---:"]
    for task in (*TASKS,"All"):
        cells = []
        tasks = TASKS if task=="All" else (task,)
        for stack in STACKS:
            cells.append((sum(matrix[t,stack][0] for t in tasks),all(matrix[t,stack][1] for t in tasks)))
        value = "unranked"
        if all(cells[i][1] for i in [0,1,4]):
            value = f"{1 - cells[4][0]/min(cells[0][0],cells[1][0]):.2%}"
        counts = [str(n) + ("" if ok else " (failed)") for n,ok in cells]
        lines.append(" | ".join([task,*counts,value]))
    lines.extend(["","Stack | E2E | Input | Output | Inference seconds | Test seconds",
                  "--- | ---: | ---: | ---: | ---: | ---:"])
    for stack in STACKS:
        group = [r for r in rows if r["stack"]==stack]
        passed = sum(r["passed"] is True for r in group)
        usage = [sum(r["usage"][f] for r in group) for f in ("input","output","model_ms")] if mode=="metered" else []
        counts = f"{usage[0]} | {usage[1]} | {usage[2]/1000:.1f}" if usage else "— | — | —"
        times = f"{sum(r['test_ms'] for r in group)/1000:.1f}" if all("test_ms" in r for r in group) else "—"
        lines.append(f"{stack} | {passed}/4 | {counts} | {times}")
    return "\n".join(lines)


if __name__=="__main__":
    root,mode=sys.argv[1:]
    rows = [json.loads(p.read_text()) for p in Path(root).glob(f"{mode}-*/*/score.json")]
    report = summary(rows,mode)
    print(report)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"],"a") as out:
            print(report,file=out)
