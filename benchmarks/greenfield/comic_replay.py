"""Execute only in network-isolated Docker. Accept exactly the declared files."""
from pathlib import Path
import hashlib
import json
import re
import subprocess as sp
import sys
import time

from trial import DRIZZLE, HOST, NEXT, OUT, SESSION, START, exercise, REV
from comic_generate import names, request

VIT = SESSION + DRIZZLE + """import {bindRelations} from '@vitnode/api/lib/relational-query'
export const relations = bindRelations(c => {
  const user = session(c.req.raw)
  return user && {user, db}
})
"""


def sources(stack, raw):
    files = json.loads(raw)
    if not isinstance(files, dict) or set(files) != set(names(stack)):
        raise ValueError("Invalid source map")
    if any(not isinstance(s, str) or not s.strip() or len(s) > 65536 for s in files.values()):
        raise ValueError("Invalid source strings")
    return files


def make_schema(raw, short=False):
    # The untrusted JSON goes over stdin, never into shell or program text.
    code = """import fs from 'node:fs'
import {relationalSchema} from '@vitnode/api/lib/relational-schema'
import {tableBindings} from '@vitnode/api/lib/record-bindings'
const spec=JSON.parse(fs.readFileSync(0,'utf8'))
const get=()=>{const {source,sql}=relationalSchema(spec);return {'schema.sql':sql,'schema.ts':source}}
console.log(JSON.stringify(process.argv[1]==='short'?tableBindings(spec,'/api/bench'):get()))"""
    proc = sp.run(["docker","run","-i","--rm","--network=none","--read-only","--cap-drop=ALL",
                   "--memory=512m","--entrypoint","node","blank","--input-type=module","-e",code,"short" if short else "vit"],
                  input=raw,text=True,capture_output=True,timeout=20)
    if proc.returncode:
        raise ValueError(proc.stderr[:500])
    data = json.loads(proc.stdout)
    allowed = {"schema.sql", "schema.ts"}
    if short:
        allowed.update({"api.js", "page.jsx"})
    if set(data) != allowed:
        raise ValueError("Invalid generator output")
    return data


def project(stack, files):
    shell = NEXT.copy() if stack == "next" else START.copy()
    if stack != "next":
        route = "src/routes/api.bench.ts"
        # Mount Hono at / without discarding the cursor query string.
        shell[route] = shell[route].replace("new URL('/',request.url)",
                                           "new URL('/'+new URL(request.url).search,request.url)")
    if stack in ("vit","short"):
        shell.update(make_schema(files["schema.json"], stack=="short"))
    shell["host.js"] = VIT if stack in ("vit","short") else HOST[stack]
    shell["benchmark-seed.sql"] = Path(__file__).with_name("comic-seed.sql").read_text()
    return {**shell, **files}


def verify_db(name):
    result = sp.run(["docker", "exec", name, "psql", "-XAt", "-h", "/tmp", "-U", "dbadmin", "blank",
                     "-c", "select count(*), min(id), max(id) from posts"],
                    timeout=30, capture_output=True, text=True, check=True)
    if result.stdout.strip() != "1000000|1|1000000":
        raise ValueError("Seed verification failed")


def main(stack, folder, mode):
    import tiktoken

    if mode not in ("metered","independent"):
        raise ValueError("Unexpected mode")
    raw = (Path(folder)/"comics.json").read_text()
    OUT.mkdir(exist_ok=True)
    row = dict(stack=stack, mode=mode, passed=False, verified_posts=0,
               sha256=hashlib.sha256(raw.encode()).hexdigest())
    if mode == "metered":
        usage = json.loads((Path(folder)/"usage.json").read_text())
        prompt = json.loads((Path(folder)/"request.json").read_text())
        if (prompt != request(stack) or usage["stack"] != stack or usage["cached"]
                or usage["digest"].removeprefix("sha256:") != REV or usage["sha256"] != row["sha256"]
                or usage["input"] + usage["output"] != usage["total"]):
            raise ValueError("Source and inference records disagree")
        row["usage"] = usage

    def verify(name):
        verify_db(name)
        row["verified_posts"] = 1000000

    try:
        files = sources(stack,raw)
        enc = tiktoken.get_encoding("o200k_base")
        row["source_tokens"] = {k:len(enc.encode_ordinary(v)) for k,v in files.items()}
        app = project(stack,files)
        for key,source in app.items():
            dest = OUT/"app"/key
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_text(source)
        started = time.monotonic()
        passed,error = exercise("comics","vit" if stack == "short" else stack,app,verify=verify,browser_timeout=135,
                                browser_spec=Path(__file__).with_name("comic.spec.mjs.in"))
        row["test_ms"] = round(1000*(time.monotonic()-started))
        row["passed"] = passed and row["verified_posts"] == 1000000
        if not passed:
            row["error"] = error[:1600]
        if (OUT/"e2e.log").exists():
            match = re.search(r"READ_TIMING=(\{[^\n]+?\})",(OUT/"e2e.log").read_text())
            if match:
                row["http"] = json.loads(match[1])
    except (ValueError, TypeError, sp.CalledProcessError, sp.TimeoutExpired) as err:
        row["error"] = str(err)[:600]
    print(json.dumps(row),flush=True)
    (OUT/"score.json").write_text(json.dumps(row,indent=2))
    if not row["passed"] and mode == "independent":
        raise SystemExit(1)


if __name__ == "__main__":
    main(*sys.argv[1:])
