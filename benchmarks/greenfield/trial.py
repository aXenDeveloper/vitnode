"""Blank app trial. Never run model output on the CI host."""
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess as sp
import sys
import tarfile
import time
import urllib.request

MODEL = "qwen2.5-coder:7b"
REV = "dae161e27b0e90dd1856c8bb3209201fd6736d8eb66298e75ed87571486f4364"
OUT = Path("greenfield-results")
STACKS = ["next", "tan", "vit"]
BRIEFS = {
    "booking": "Appointments. Staff alone Add future unique slot (input slot datetime-local, send ISO). Show slots. Book free slot atomically, concurrent requests have one winner. Only holder sees and may Cancel. No Book on held slot.",
    "listings": "Classifieds. Members Add title and positive integer price. Show both. Only staff and owner see pending ads. Only staff may Approve pending ad. Only owner may Remove. Include search input name=search filtering titles live case-insensitively.",
    "courses": "Courses. Staff alone Add title and body. List titles. Never expose body even in GET except to staff and enrolled member. Enroll self, then Complete own enrollment only. Show Completed persistently and only to that member.",
    "tickets": "Support. Members Add title. Only creator and staff list each ticket and read all replies, and may Reply (input body). Only staff may Close. Show Closed and prohibit replies after closure.",
    "social": "Social feed. Members Add body, Like once per member and Comment (input body). Show post, comments and count in output data-testid=likes as '1 like' for one. Only staff may Hide. Never return hidden posts.",
}
COMMON = """Build this entire MVP from scratch. Write three complete files. No imports from other projects. PostgreSQL 16 empty, No existing tables. Use TEXT for user names from the HTTP-only session cookie, no foreign keys to external tables or inline ENUM. Return current role with the GET data. schema.sql creates tables with serial id starting at 1. Server must enforce roles. Test authentication is cookie session=alice|bob|staff (only staff is privileged, reject unknown). GET /api/bench returns JSON for the current member. POST /api/bench accepts JSON {op, id?, ...fields}, op is lowercase button verb, id integer. Return 2xx or 4xx on denial. Client React JSX default export a page. Render main when loaded, one article per visible record. Use named inputs as specified. Buttons exactly capitalized as in brief, inside article except Add. Hide unauthorized buttons. Refresh after mutations. Show role=alert on failure. No mocks. Include every import. Write concise readable implementations. Return JSON of raw files without markdown."""
TECH = {
    "next": "Next.js App Router. Write app/page.jsx ('use client', local shadcn-style Button), app/api/bench/route.js exporting GET/POST(request). Use NextRequest.cookies and @supabase/postgrest-js PostgrestClient('http://127.0.0.1:3001') against local PostgREST, including rpc defined in schema.sql if needed.",
    "tan": "TanStack Start. Write page.jsx, and api.js exporting default Hono app with GET and POST '/' (mounted at /api/bench). Use getCookie from hono/cookie. Drizzle via drizzle(postgres(process.env.DATABASE_URL)) from drizzle-orm/postgres-js and postgres. db.execute with sql tagged template from drizzle-orm returns array.",
    "vit": "VitNode on TanStack Start. Write page.jsx and api.js exporting default jsonResource({actor:c=>userOrNull,input:zodSchema,read:async user=>jsonValue,write:async(user,data)=>successBoolean}) named import from @vitnode/api/lib/json-resource. Hono getCookie from hono/cookie. Page uses {data,failed,write} = useJsonResource('/api/bench') from @vitnode/core/hooks/use-json-resource for auto GET and async write(json) with refresh. Use drizzle(postgres(process.env.DATABASE_URL)) from drizzle-orm/postgres-js and postgres. db.execute with sql tagged template from drizzle-orm returns array.",
}

# No HTML content, state, forms, actor lookup, queries or user actions in these
# framework entry points. The generator must supply the entire page and API.
START = {
    "vite.config.js": """import {defineConfig} from 'vite'
import {tanstackStart} from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
export default defineConfig({cacheDir:'/tmp/cache',plugins:[tanstackStart(),react()]})""",
    "src/router.tsx": """import {createRouter} from '@tanstack/react-router'
import {routeTree} from './routeTree.gen'
export function getRouter(){return createRouter({routeTree})}""",
    "src/routes/__root.tsx": """import {createRootRoute,HeadContent,Outlet,Scripts} from '@tanstack/react-router'
export const Route=createRootRoute({component:Root})
function Root(){return <html><head><HeadContent/></head><body><Outlet/><Scripts/></body></html>}""",
    "src/routes/index.tsx": """import {createFileRoute} from '@tanstack/react-router'
import Page from '../../page.jsx'
export const Route=createFileRoute('/')({component:Page,ssr:false})""",
    "src/routes/api.bench.ts": """import {createFileRoute} from '@tanstack/react-router'
async function forward({request}) {
  const {default:api}=await import('../../api.js')
  return api.fetch(new Request(new URL('/',request.url),request))
}
export const Route=createFileRoute('/api/bench')({server:{handlers:{GET:forward,POST:forward}}})""",
}
NEXT = {"app/layout.jsx":"export default function Layout({children}){return <html><body>{children}</body></html>}"}


def paths(stack):
    return ["schema.sql", "app/api/bench/route.js", "app/page.jsx"] if stack == "next" else ["schema.sql", "api.js", "page.jsx"]


def ask(task, stack, previous=None, failure=None):
    keys = paths(stack)
    prompt = "\n".join([BRIEFS[task], COMMON, TECH[stack], "File keys " + ", ".join(keys)])
    if previous and "psql:schema.sql:" in failure:
        keys = ["schema.sql"]
        prompt = "Fix only PostgreSQL 16 syntax or missing relations in this empty database. Preserve column names. No existing tables. Return schema.sql."
        previous = {"schema.sql":previous["schema.sql"]}
        failure = failure[failure.index("psql:schema.sql:"):][:280]
    if previous:
        prompt += "\nReplace only broken files. Return full contents of changed files only.\n" + json.dumps(previous, separators=(",", ":")) + "\nFailure: " + failure
    schema = {"type":"object", "additionalProperties":False, "properties":{k:{"type":"string"} for k in keys}}
    if not previous or len(keys) == 1:
        schema["required"] = keys
    return {"model":MODEL, "prompt":prompt, "format":schema, "stream":False,
            "keep_alive":0, "options":{"temperature":0, "seed":41, "num_ctx":8192, "num_predict":3600}}


def api(path, body=None):
    req = urllib.request.Request("http://127.0.0.1:11434/api/" + path,
                                 data=json.dumps(body).encode() if body else None, headers={"Content-Type":"application/json"})
    with urllib.request.urlopen(req, timeout=1600) as response:
        return json.load(response)


def pack(project):
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w") as archive:
        for name, source in project.items():
            raw = source.encode()
            header = tarfile.TarInfo(name)
            header.size = len(raw)
            archive.addfile(header, io.BytesIO(raw))
    return buffer.getvalue()


def exercise(task, stack, project, smoke=False):
    name = "blank-app-" + os.urandom(8).hex()
    limits = ["--cap-drop=ALL","--security-opt=no-new-privileges","--pids-limit=512",
              "--memory=7g","--read-only","--tmpfs=/tmp:rw,exec,nosuid,size=4g,mode=1777","--shm-size=512m"]
    cmd = ["docker","run","-i","--name",name,"--network=none",*limits,"blank",stack]
    start = time.monotonic()
    proc = None
    try:
        with open(OUT/"server.log","wb") as stream:
            proc = sp.Popen(cmd, stdin=sp.PIPE, stdout=stream, stderr=stream)
            proc.stdin.write(pack(project))
            proc.stdin.close()
            for _ in range(90):
                if proc.poll() is not None:
                    return False, (OUT/"server.log").read_text(errors="replace")[-2300:]
                probe = sp.run(["docker","exec",name,"node","-e",
                                "fetch('http://127.0.0.1:3100/').then(r=>process.exit(r.ok?0:1))"],
                               capture_output=True, timeout=45)
                if not probe.returncode:
                    break
                time.sleep(1)
            else:
                return False, (OUT/"server.log").read_text(errors="replace")[-2300:]
            if smoke:
                check = sp.run(["docker","exec",name,"node","-e",
                                "fetch('http://127.0.0.1:3100/api/bench',{headers:{cookie:'session=alice'}}).then(async r=>process.exit(r.ok && await r.text()==='[]'?0:1))"],
                               capture_output=True, timeout=50)
                return check.returncode == 0, (OUT/"server.log").read_text(errors="replace")[-2600:]
            test = sp.run(["docker","run","-i","--rm","--network=container:"+name,*limits,
                           "-e","BENCH_APP="+task,"-e","BENCH_URL=http://127.0.0.1:3100",
                           "--entrypoint","bash","blank","-c",
                           "cd /tmp && ln -s /deps/node_modules . && cat >browser.spec.mjs && node_modules/.bin/playwright test browser.spec.mjs --reporter=line --workers=1"],
                          input=Path("benchmarks/apps/browser.spec.mjs.in").read_bytes(),
                          stdout=sp.PIPE, stderr=sp.STDOUT, timeout=80)
            error = test.stdout.decode(errors="replace")
            (OUT/"e2e.log").write_text(error)
            return test.returncode == 0, error[:1050] + (OUT/"server.log").read_text(errors="replace")[-550:]
    except (sp.TimeoutExpired, BrokenPipeError) as error:
        return False, str(error)
    finally:
        sp.run(["docker","rm","-f",name], capture_output=True)
        if proc:
            proc.wait(timeout=20)


def run(task, stack):
    assert task in BRIEFS and stack in STACKS
    OUT.mkdir(exist_ok=True)
    digest = next(m["digest"] for m in api("tags")["models"] if m["name"] == MODEL)
    if digest.removeprefix("sha256:") != REV:
        raise ValueError("unrecognized model revision")
    project = {}
    records = []
    error = ""
    for i in range(2):
        payload = ask(task, stack, project, error)
        started = time.monotonic()
        response = api("generate", payload)
        elapsed = round(1000*(time.monotonic()-started))
        text = response["response"]
        row = dict(input=response["prompt_eval_count"], output=response["eval_count"], model_ms=elapsed,
                   reason=response.get("done_reason"), passed=False, sha256=hashlib.sha256(text.encode()).hexdigest())
        if min(row["input"], row["output"]) <= 0:
            raise ValueError("empty usage counters")
        (OUT/f"call-{i}.json").write_text(json.dumps(dict(request=payload, response=text, counters=row),indent=2))
        try:
            files = json.loads(text)
            if not isinstance(files,dict) or not files or any(k not in paths(stack) or not isinstance(v,str) or not v.strip() for k,v in files.items()):
                raise ValueError("invalid file map")
            project.update(files)
            if set(project) != set(paths(stack)):
                raise ValueError("missing source files")
            full = {**(NEXT if stack=="next" else START), **project}
            for path, code in full.items():
                dest = OUT/"app"/path
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_text(code)
            start = time.monotonic()
            row["passed"], error = exercise(task,stack,full)
            row["test_ms"] = round(1000*(time.monotonic()-start))
            for log in ["server.log", "e2e.log"]:
                if (OUT/log).exists():
                    (OUT/log).rename(OUT/f"{i}-{log}")
        except ValueError as exc:
            error = str(exc)
        records.append(row)
        print(json.dumps({"task":task,"stack":stack,"attempt":i+1,**row}),flush=True)
        print(json.dumps({"checkpoint":error[:350] if not row["passed"] else "pass"}),flush=True)
        (OUT/f"{task}-{stack}.json").write_text(json.dumps(dict(task=task,stack=stack,attempts=records,digest=digest)))
        if row["passed"]:
            break


def report():
    rows = [json.loads(p.read_text()) for p in OUT.glob("*/*-*.json") if not p.name.startswith("call-")]
    if len(rows)!=15 or {(r["task"],r["stack"]) for r in rows}!={(t,s) for t in BRIEFS for s in STACKS}:
        raise ValueError("Missing or duplicate run")
    if any(r["digest"].removeprefix("sha256:")!=REV for r in rows):
        raise ValueError("mixed models")
    lines = ["## Empty-project app trial", "", "Stack | E2E | Input | Output | Total | Model s | Test s", "--- | ---: | ---: | ---: | ---: | ---: | ---:"]
    totals = {}
    for stack in STACKS:
        group = [r for r in rows if r["stack"]==stack]
        passed = sum(r["attempts"][-1]["passed"] for r in group)
        def aggregate(key):
            return sum(a.get(key,0) for r in group for a in r["attempts"])
        total = totals[stack] = aggregate("input") + aggregate("output")
        lines.append(f"{stack} | {passed}/5 | {aggregate('input')} | {aggregate('output')} | {total} | {aggregate('model_ms')/1000:.1f} | {aggregate('test_ms')/1000:.1f}")
    if all(r["attempts"][-1]["passed"] for r in rows):
        savings = 1 - totals["vit"]/min(totals["next"], totals["tan"])
        lines.append(f"Reduction vs cheaper baseline {savings:.2%}. Target met: {savings >= 0.7}")
    else:
        lines.append("Unranked. Some apps failed. All attempts counted.")
    print("\n".join(lines))
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"],"a") as out:
            print("\n".join(lines),file=out)


if __name__=="__main__":
    report() if sys.argv[1]=="report" else run(*sys.argv[1:])
