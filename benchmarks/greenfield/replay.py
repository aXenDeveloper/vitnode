"""Score generated files, with no inference. Never import user projects on the runner."""
from pathlib import Path
import json
import sys
import time

from trial import BRIEFS, STACKS, OUT, exercise, paths, NEXT, START


def unpack(source, stack):
    files = json.loads(source)
    if not isinstance(files, dict) or set(files) != set(paths(stack)):
        raise ValueError("unexpected file names")
    if any(not isinstance(s, str) or not s.strip() or len(s) > 65536 for s in files.values()):
        raise ValueError("invalid source")
    return files


def main(folder, variant):
    import tiktoken

    stack = "vit" if variant in ("optimized", "forms") else variant
    if stack not in STACKS:
        raise ValueError("unknown stack")
    OUT.mkdir(exist_ok=True)
    encoder = tiktoken.get_encoding("o200k_base")
    totals = [0, 0, 0]
    passed = 0
    for task in BRIEFS:
        files = unpack((Path(folder)/variant/(task+".json")).read_text(), stack)
        sizes = [len(encoder.encode_ordinary(files[k])) for k in paths(stack)]
        totals = [a+b for a,b in zip(totals, sizes)]
        project = {**(NEXT if stack=="next" else START), **files}
        for path, code in project.items():
            dest = OUT/task/path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(code)
        start = time.monotonic()
        ok, error = exercise(task, stack, project)
        passed += int(ok)
        for log in ["server.log", "e2e.log"]:
            if (OUT/log).exists():
                (OUT/log).rename(OUT/task/log)
        result = dict(task=task, variant=variant, tokens=sizes, passed=ok,
                      test_ms=round((time.monotonic()-start)*1000), error="" if ok else error)
        print(json.dumps(result), flush=True)
        (OUT/task/"result.json").write_text(json.dumps(result, indent=2))
    print(json.dumps(dict(variant=variant, totals=totals, sources=sum(totals), passed=passed)))
    if passed != len(BRIEFS):
        raise SystemExit(1)


if __name__ == "__main__":
    main(*sys.argv[1:])
