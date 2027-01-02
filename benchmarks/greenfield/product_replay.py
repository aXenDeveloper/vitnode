"""Run one original three-file submission without altering its code."""
from pathlib import Path
import hashlib
import json
import re
import shutil
import subprocess as sp
import sys
import time

from product_generate import files, request, SPEC
from trial import DRIZZLE, HOST, MODEL, NEXT, OUT, REV, SESSION, START, exercise

ROOT = Path(__file__).parent
SEEDS = {
    "shop": ("products","title,price,stock","'Item '||i, 900, 2"),
    "forum": ("topics","title,owner,locked","'Topic '||i, 'staff', false"),
    "membership": ("plans","title,price,secret","'Plan '||i, 1000, 'Private '||i"),
    "salon": ("slots","stylist,slot,holder","'Stylist '||i, now()+i*interval '1 minute', null"),
}

# Host glue wires an authenticated Hono handler to the same TanStack shell.
SCOPE = SESSION + DRIZZLE + """
const actor = c => {
  const user = session(c.req.raw)
  return user && {user, db}
}
"""
VIT = SCOPE + """import {jsonResource} from '@vitnode/api/lib/json-resource'
export const resource = options => jsonResource({...options, actor})
"""
FAST = SCOPE + """import {bindActions} from '@vitnode/api/lib/query-actions'
export {insert, update} from '@vitnode/api/lib/query-actions'
export const actions = bindActions(actor)
"""
COMPACT = SCOPE + """import {bindTableActions} from '@vitnode/api/lib/query-actions'
export const table = bindTableActions(actor)
"""
MODEL_HOST = """export {sql} from 'drizzle-orm'
export {actionModel as model} from '@vitnode/api/lib/query-model'
"""
MODEL_HANDLER = SCOPE + """import {bindActions} from '@vitnode/api/lib/query-actions'
import definition from './api.js'
export default bindActions(actor)(definition.actions)
"""
MODEL_MIGRATION = """import {writeFileSync} from 'node:fs'
import definition from './api.js'
writeFileSync('schema.sql', definition.migration, {flag:'wx'})
"""
BINDING = """import {actionView} from '@vitnode/core/hooks/use-records'
import View from './view.jsx'
export default actionView('/api/bench', View)
"""


def product_files(stack):
    if stack == "model":
        return ["api.js", "view.jsx"]
    return files("lean" if stack == "compact" else stack)


def project(stack, task, source):
    expected = product_files(stack)
    if not isinstance(source, dict) or set(source) != set(expected):
        raise ValueError("Invalid file map")
    if any(not isinstance(s,str) or not s.strip() or len(s)>65536 for s in source.values()):
        raise ValueError("Invalid source")
    shell = (NEXT if stack=="next" else START).copy()
    hosts = {**HOST, "model": MODEL_HOST, "compact": COMPACT, "lean": FAST, "fast": FAST, "vit": VIT}
    shell["host.js"] = hosts[stack]
    if stack in ("fast","lean","compact","model"):
        shell["page.jsx"] = BINDING
    if stack == "model":
        shell["benchmark-model.mjs"] = MODEL_MIGRATION
        shell["bound.js"] = MODEL_HANDLER
        route = "src/routes/api.bench.ts"
        shell[route] = shell[route].replace("../../api.js", "../../bound.js")
    table, columns, values = SEEDS[task]
    shell["benchmark-seed.sql"] = (
        f"INSERT INTO {table}({columns}) SELECT {values} FROM generate_series(1,1000000) i;\n"
        f"ANALYZE {table};\n"
    )
    return {**shell, **source}


def verify_db(name, table):
    proc = sp.run(["docker","exec",name,"psql","-XAt","-h","/tmp","-U","dbadmin","blank",
                   "-c",f"select count(*),min(id),max(id) from {table}"],
                  check=True, capture_output=True, text=True, timeout=30)
    if proc.stdout.strip() != "1000000|1|1000000":
        raise ValueError("Unexpected seed count or range")


def check_usage(row, usage):
    if (usage["model"] != MODEL or usage["digest"].removeprefix("sha256:") != REV
            or usage["cached"] or usage["task"] != row["task"] or usage["stack"] != row["stack"]
            or usage["sha256"] != row["sha256"] or min(usage["input"],usage["output"],usage["model_ms"])<=0
            or usage["total"] != usage["input"] + usage["output"]):
        raise ValueError("Mismatched or incomplete inference counters")


def run(task, stack, folder, mode):
    import tiktoken

    available = set(SPEC["stacks"])
    if mode=="independent":
        available.update(("compact","model"))
    if task not in SPEC["tasks"] or stack not in available or mode not in ("metered","independent"):
        raise ValueError("Unknown variant")
    raw = (folder/"app.json").read_bytes()
    row = dict(task=task,stack=stack,mode=mode,passed=False,verified_rows=0,
               sha256=hashlib.sha256(raw).hexdigest())
    if mode=="metered":
        if json.loads((folder/"request.json").read_text()) != request(task,stack):
            raise ValueError("Different prompt or model settings")
        row["usage"] = json.loads((folder/"usage.json").read_text())
        check_usage(row,row["usage"])
    OUT.mkdir(exist_ok=True)
    dest = OUT/task
    dest.mkdir(exist_ok=True)
    for name in ("server.log","e2e.log"):
        (OUT/name).unlink(missing_ok=True)

    def verify(name):
        verify_db(name, SEEDS[task][0])
        row["verified_rows"] = 1000000
        if stack == "model":
            ddl = sp.run(["docker","exec",name,"head","-c","65537","/tmp/app/schema.sql"],
                         check=True, capture_output=True, text=True, timeout=10).stdout
            if not ddl.strip() or len(ddl)>65536:
                raise ValueError("Unexpected migration size")
            row["generated_sql_tokens"] = len(enc.encode_ordinary(ddl))

    try:
        submitted = json.loads(raw)
        app = project(stack,task,submitted)
        enc = tiktoken.get_encoding("o200k_base")
        row["source_tokens"] = {k:len(enc.encode_ordinary(v)) for k,v in submitted.items()}
        started = time.monotonic()
        passed,error = exercise(task,"vit" if stack in ("fast","lean","compact","model") else stack,app,
                                browser_spec=ROOT/"product.spec.mjs.in",verify=verify,browser_timeout=140)
        row["test_ms"] = round((time.monotonic()-started)*1000)
        row["passed"] = passed and row["verified_rows"]==1000000
        if not passed:
            row["error"] = error[:1650]
        if (OUT/"e2e.log").exists():
            log = (OUT/"e2e.log").read_text()
            match = re.search(r"READ_TIMING=(\{[^\n]+?\})",log)
            if match:
                row["http"] = json.loads(match[1])
            match = re.search(r"BENCH_FAILED_STEP=([^\r\n]+)",log)
            if match:
                row["checkpoint"] = match[1][:50]
    except (ValueError,TypeError,sp.CalledProcessError,sp.TimeoutExpired) as err:
        row["error"] = str(err)[:500]
    for name in ("server.log","e2e.log"):
        if (OUT/name).exists():
            shutil.move(OUT/name,dest/name)
    if not row["passed"]:
        row.setdefault("checkpoint","startup" if "source_tokens" in row else "file map")
    (dest/"score.json").write_text(json.dumps(row,indent=2))
    print("SCORE "+json.dumps(row),flush=True)
    return row


if __name__=="__main__":
    stack,mode,folder=sys.argv[1:]
    root=Path(folder)
    results=[]
    if mode=="independent" and (root/stack/"brief.txt").is_file():
        import tiktoken
        brief = (root/stack/"brief.txt").read_text()
        print("BRIEF_TOKENS="+str(len(tiktoken.get_encoding("o200k_base").encode_ordinary(brief))),flush=True)
    for task in SPEC["tasks"]:
        path = root/f"raw-{task}-{stack}" if mode=="metered" else root/stack/task
        results.append(run(task,stack,path,mode))
    if mode=="independent" and not all(r["passed"] for r in results):
        raise SystemExit(1)
