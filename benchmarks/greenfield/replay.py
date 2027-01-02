"""Score generated files, with no inference. Never import user projects on the runner."""
from pathlib import Path
import json
import subprocess
import sys
import time

from trial import BRIEFS, STACKS, OUT, exercise, paths, NEXT, START, HOST, SESSION, DRIZZLE


RECORD_HOST = SESSION + DRIZZLE + """import { bindRecords } from '@vitnode/api/lib/record-store'
export const records = bindRecords(c => {
  const user = session(c.req.raw)
  return user && {user, db}
})
"""


def bindings():
    # Trusted framework only. The runner never evaluates any of the authored sources.
    code = """import { recordBindings } from '@vitnode/api/lib/record-bindings'
console.log(JSON.stringify(recordBindings('bench_records', '/api/bench')))"""
    raw = subprocess.check_output([
        "docker", "run", "--rm", "--network=none", "--read-only",
        "--entrypoint", "node", "blank", "--input-type=module", "-e", code
    ], timeout=15)
    return unpack(raw, "vit", True)


def sources(stack, records, compact=False):
    if compact:
        if not records or stack != "vit":
            raise ValueError("compact bindings require VitNode")
        return ["fields.js", "rules.js", "view.jsx"]
    return paths(stack) + (["contract.js"] if records else [])


def unpack(source, stack, records=False, compact=False):
    files = json.loads(source)
    if not isinstance(files, dict) or set(files) != set(sources(stack, records, compact)):
        raise ValueError("unexpected file names")
    if any(not isinstance(s, str) or not s.strip() or len(s) > 65536 for s in files.values()):
        raise ValueError("invalid source")
    return files


def main(folder, variant, mode=None):
    import tiktoken

    stack = "vit" if variant in ("optimized", "forms", "compact", "refined", "brief") else variant
    if stack not in STACKS:
        raise ValueError("unknown stack")
    OUT.mkdir(exist_ok=True)
    encoder = tiktoken.get_encoding("o200k_base")
    if mode not in (None, "records"):
        raise ValueError("unexpected mode")
    records = mode == "records"
    compact = variant in ("compact", "refined", "brief")
    keys = sources(stack, records, compact)
    generated = bindings() if compact else {}
    wiring = sum(len(encoder.encode_ordinary(s)) for s in generated.values())
    totals = [0] * len(keys)
    passed = 0
    for task in BRIEFS:
        files = unpack((Path(folder)/variant/(task+".json")).read_text(), stack, records, compact)
        sizes = [len(encoder.encode_ordinary(files[k])) for k in keys]
        totals = [a+b for a,b in zip(totals, sizes)]
        project = {**(NEXT if stack=="next" else START), **generated, **files}
        if records:
            project["host.js"] = RECORD_HOST if stack == "vit" else HOST[stack]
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
        result = dict(task=task, variant=variant, tokens=sizes, generated=wiring, passed=ok,
                      test_ms=round((time.monotonic()-start)*1000), error="" if ok else error)
        print(json.dumps(result), flush=True)
        (OUT/task/"result.json").write_text(json.dumps(result, indent=2))
    print(json.dumps(dict(variant=variant, totals=totals, sources=sum(totals), passed=passed)))
    if passed != len(BRIEFS):
        raise SystemExit(1)


if __name__ == "__main__":
    main(*sys.argv[1:])
