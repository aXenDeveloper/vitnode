"""Blank app trial. Never run model output on the CI host."""
import hashlib
import io
import json
import os
import re
from pathlib import Path
import subprocess as sp
import sys
import tarfile
import time
import urllib.request

MODEL = "qwen3.5:9b"
REV = "56671c2ab9385f9cfcb404638e32cd62d88e3501d44822208363c010179a3c90"
OUT = Path("greenfield-results")
REASONING = os.getenv("TRIAL_MODE", "json") == "reasoning"
STACKS = ["next", "tan", "vit"]
BRIEFS = {
    "booking": "Appointments. Staff alone Add future unique slot (input slot datetime-local, send ISO). Show slots. Book free slot atomically, concurrent requests have one winner. Only holder sees and may Cancel. No Book on held slot.",
    "listings": "Classifieds. Members Add title and positive integer price. Show both. Only staff and owner see pending ads. Only staff may Approve pending ad. Only owner may Remove. Include search input name=search filtering titles live case-insensitively.",
    "courses": "Courses. Staff alone Add title and body. List titles. Never expose body even in GET except to staff and enrolled member. Enroll self, then Complete own enrollment only. Show Completed persistently and only to that member.",
    "tickets": "Support. Members Add title. Only creator and staff list each ticket and read all replies, and may Reply (input body). Only staff may Close. Show Closed and prohibit replies after closure.",
    "social": "Social feed. Members Add body, Like once per member and Comment (input body). Show post, comments and count in output data-testid=likes as '1 like' for one. Only staff may Hide. Never return hidden posts.",
}
COMMON = """Build the whole MVP from scratch. Provide four complete source files, in JSON without markdown.
schema.sql creates your PostgreSQL 16 tables (serial primary key starting at 1). Empty database. Member IDs are text. No external tables. Never consume a sequence on denied writes.
contract.js exports named contract = {input,output} with Zod 4 schemas for the POST body and GET result. Import {z} from 'zod'. Use it on both client and server. All fields must survive parsing. POST /api/bench accepts JSON {op, id?, ...fields}, lowercase verb for op, integer id. Enforce roles and row access on server. 2xx success, 4xx denial. GET /api/bench JSON {rows:array,meta:{id:string,staff:boolean}}. Host provides verified identity for alice,bob,staff. Unknown sessions unauthorized. No other services or mocks.
Default export React JSX page. Render <main> only once data loaded, one <article> per visible record. Use named inputs exactly as specified and button labels exactly capitalized as in brief. Place buttons inside article except Add. Hide unauthorized controls. Refresh after mutations. Show role=alert on error. Use concise readable code. Include every import. No TypeScript."""
TECH = {
    "next": """Next.js App Router. app/page.jsx starts 'use client', local shadcn-style Button. Import {contract} from '../contract.js'. app/api/bench/route.js exports GET and POST(request), imports {contract} from '../../../contract.js' and {db,session} from '../../../host.js'. session(request) returns {id,staff} or null. db is Supabase PostgrestClient, use await db.from(table)... or db.rpc(name,args) with SQL function defined in schema.sql. Check {data,error}. Validate both sides with contract.input.parse and contract.output.parse.""",
    "tan": """TanStack Start. page.jsx and api.js import {contract} from './contract.js'. Validate both sides with contract.input.parse and contract.output.parse. api.js imports {Hono,db,sql,session} from './host.js'. Export default Hono app with GET and POST '/' (mounted at /api/bench). session(c.req.raw) returns {id,staff} or null. Drizzle await db.execute(sql`...`) returns array, use ${value} parameters. Check RETURNING rows.""",
    "vit": """VitNode on TanStack Start. page.jsx and api.js import {contract} from './contract.js'. Client import {useJsonResource} from '@vitnode/core/hooks/use-json-resource'. const {data,failed,write}=useJsonResource('/api/bench',contract) auto GET, async write(payload) returns boolean and refreshes. Server import {resource,sql} from './host.js'. export default resource({contract,meta:({user})=>user,select:({user})=>sql`...`,change:({user},input)=>...}). user={id,staff}. Both sides validate automatically. select returns Drizzle sql tagged template. change returns false to deny or one PostgreSQL mutation sql tagged template with RETURNING id, no semicolon. Use ${value} parameters. Empty RETURNING denies.""",
}

# Only framework services and synthetic identities. No UI, tables or operations.
SESSION = """export function session(request) {
  const id = /(?:^|;\\s*)session=([^;]+)/.exec(request.headers.get('cookie') || '')?.[1]
  return ['alice','bob','staff'].includes(id) ? {id,staff:id==='staff'} : null
}
"""
DRIZZLE = """import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
export { sql } from 'drizzle-orm'
export const db = drizzle(postgres(process.env.DATABASE_URL))
"""
HOST = {
    "next": SESSION + """import { PostgrestClient } from '@supabase/postgrest-js'
export const db = new PostgrestClient('http://127.0.0.1:3001')
""",
    "tan": SESSION + DRIZZLE + "export { Hono } from 'hono'\n",
    "vit": SESSION + DRIZZLE + """import { bindQueries } from '@vitnode/api/lib/query-resource'
export const resource = bindQueries(c => {
  const user = session(c.req.raw)
  return user && {user, db}
})
""",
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


RECORD_PROMPT = """Write all 3 files from scratch, valid JavaScript in JSON. No markdown.
fields.js exports default [publicFields,commands]. Each is an object. Map public fields to type strings 'text','int' (positive),'count' (nonnegative),'flag' (boolean),'instant' (ISO),'strings' (string array). Append ? for optional output. Omit id, it is automatic. commands maps exact Capitalized button names to input field objects with those types, {} for no fields.
rules.js exports default {create:{Verb:[u=>boolean,(u,fields)=>newState]},view:(u,r)=>publicObjectOrFalseToHide,change:{Verb:[(u,r)=>boolean,(u,r,fields)=>patchObject]}}. Replace Verb with command names. Each goes in create OR change. u={id,staff} verified member, id is text. r is current private JSON state. Return false to deny, null patch deletes. Optional key:r=>string enforces uniqueness. Guards control buttons and server authorization. PostgreSQL saves changes atomically, Zod validates public output and inputs on both sides.
view.jsx exports default React function receiving {rows,error,controls}. Write your own JSX <main> including {error} and {controls()} for create forms. Map rows to <article key={r.id}> with fields and {controls(r)} for authorized actions. Forms supply named inputs, send ISO times and refresh automatically. Implement any search manually. Keep code concise."""


GUIDE = """Implement the request in three short JS files. Use this precise syntax. Substitute ALL field names, action names, conditions and expressions yourself.
fields.js: export default [{x:'text'},{Insert:{x:'text'},Edit:{}}]
Exactly an ARRAY of two maps. First map public fields. Second map exact button names to inputs. Never declare id. Types text, int (positive), count, flag, instant (ISO), strings (string array). Append ? for optional output.
rules.js: export default {create:{Insert:[u=>condition,(u,f)=>initialObject]},view:(u,r)=>visible && publicObject,change:{Edit:[(u,r)=>condition,(u,r,f)=>patchObject]}}
u.id is member string, u.staff boolean, f submitted fields, r private state. No imports. Use each requested verb exactly once. Optional key:r=>string is unique. Return null patch to delete. Framework handles persistence, validation, atomic writes and strips nonpublic fields. Visibility also gates changes.
view.jsx: export default function App({rows,error,controls}) with your own JSX. Render main containing {error} and {controls()} for creation. Map rows to article keyed by r.id with data and {controls(r)}. Controls include all authorized inputs and buttons. No custom handlers except search. Automatic JSX. Only import useState when needed. No extra features. Use exact names.
Request:"""


def ask(task, stack, previous=None, failure=None, reasoning=REASONING, compact=False, guided=False):
    keys = ["schema.sql", "contract.js", *paths(stack)[1:]]
    prompt = "\n".join([BRIEFS[task], COMMON, TECH[stack], "File keys " + ", ".join(keys)])
    if compact:
        if stack != "vit" or reasoning:
            raise ValueError("compact mode requires VitNode JSON")
        keys = ["fields.js", "rules.js", "view.jsx"]
        prompt = "\n".join([BRIEFS[task], RECORD_PROMPT, "File keys " + ", ".join(keys)])
        if guided:
            prompt = GUIDE + "\n" + BRIEFS[task]
    elif previous and failure and "psql:schema.sql:" in failure:
        keys = ["schema.sql"]
        prompt = "Fix only PostgreSQL 16 syntax or missing relations in this empty database. Preserve column names. No existing tables. Return schema.sql."
        previous = {"schema.sql":previous["schema.sql"]}
        failure = failure[failure.index("psql:schema.sql:"):][:280]
    if previous and guided:
        match = re.search(r"BENCH_FAILED_STEP=([^\r\n]+)", failure)
        issue = re.search(r"BENCH_CLIENT_ERROR=([^\r\n]+)", failure)
        if issue:
            failure = issue[1][:260]
        elif match:
            failure = match[1] + " failed. " + failure.split("Error: ")[-1][:230]
        if not re.search(r"export\s+default\s*\[", previous.get("fields.js", "")):
            failure = "fields.js must export default [fields,commands], NOT an object. Fix imports and names too."
        failure = "Correct the cause. Never repeat an unchanged file. " + failure
    if previous:
        prompt += "\nReplace only broken files. Return full contents of changed files only.\n" + json.dumps(previous, separators=(",", ":")) + "\nFailure: " + failure[:1600]
    if reasoning:
        prompt = prompt.replace("in JSON without markdown", "in separate source blocks")
        prompt += """
Return each file as a standalone code block, with the exact path on its own line prefixed by @@ and a space, followed by a fenced code block. No summaries. Example format:
@@ schema.sql
```sql
<your full SQL>
```
For a full project, write schema, contract, server, page in that order. On repair output only files you change.
Use a short plan. Keep the sources compact. Double-check syntax, imports and browser requirements. Never trust a member id in the body. The Add form is outside articles. On a new database expect zero articles, even for staff. Do not access data until loaded. Use exact button texts, field names and JSON keys. Return only file blocks."""
        return {"model":MODEL, "prompt":prompt, "stream":False, "think":True, "keep_alive":0,
                "options":{"temperature":0.4, "seed":41, "num_ctx":16384, "num_predict":6144}}
    schema = {"type":"object", "additionalProperties":False, "properties":{k:{"type":"string"} for k in keys}}
    if not previous or len(keys) == 1:
        schema["required"] = keys
    return {"model":MODEL, "prompt":prompt, "format":schema, "stream":False,
            "keep_alive":0, "think":False, "options":{"temperature":0, "seed":41, "num_ctx":12288, "num_predict":4096}}


def parse_sources(text, reasoning):
    if not reasoning:
        return json.loads(text)
    files = {}
    blocks = re.finditer(r"^@@[ \t]+([^\r\n]+)\r?\n\s*```[^\n]*\n(.*?)^```[ \t\r]*$", text, re.M | re.S)
    for match in blocks:
        name = match[1].strip()
        if name in files:
            raise ValueError("duplicate source")
        files[name] = match[2]
    if not files:
        raise ValueError("no complete @@ path blocks")
    return files


def api(path, body=None):
    req = urllib.request.Request("http://127.0.0.1:11434/api/" + path,
                                 data=json.dumps(body).encode() if body else None, headers={"Content-Type":"application/json"})
    with urllib.request.urlopen(req, timeout=3300) as response:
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


def diagnostics():
    log = (OUT/"server.log").read_text(errors="replace")
    if "psql:schema.sql:" in log:
        return log[log.index("psql:schema.sql:"):][:720]
    messages = [line.strip()[:200] for line in log.splitlines()
                if re.search(r"error|exception|cannot|invalid|failed|unexpected|not found|not defined|syntax", line, re.I)]
    return "\n".join(dict.fromkeys(messages))[:740] or log[-700:]


def exercise(task, stack, project, smoke=False, *, browser_spec="benchmarks/apps/browser.spec.mjs.in", verify=None, browser_timeout=80):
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
                    return False, diagnostics()
                probe = sp.run(["docker","exec",name,"node","-e",
                                "fetch('http://127.0.0.1:3100/').then(r=>process.exit(r.ok?0:1))"],
                               capture_output=True, timeout=45)
                if not probe.returncode:
                    break
                time.sleep(1)
            else:
                return False, diagnostics()
            if verify is not None:
                verify(name)
            if smoke:
                check = sp.run(["docker","exec",name,"node","-e",
                                "fetch('http://127.0.0.1:3100/api/bench',{headers:{cookie:'session=alice'}}).then(async r=>process.exit(r.ok && await r.text()==='[]'?0:1))"],
                               capture_output=True, timeout=50)
                if stack == "vit" and check.returncode == 0:
                    # Independent transport check. Never expose the probe to the model.
                    check = sp.run(["docker","exec",name,"node","--input-type=module","-e", """
const url = 'http://127.0.0.1:3100/api/bench'
for (const [member,id,status] of [['unknown',1,401],['alice',1,409],['staff',0,400],['staff',1,204],['staff',1,409]]) {
  const response = await fetch(url,{method:'POST',headers:{cookie:'session='+member,'content-type':'application/json'},body:JSON.stringify({id})})
  if(response.status !== status) throw Error('Expected '+status+', received '+response.status)
}
const result = await fetch(url, {headers:{cookie:'session=alice'}})
if (JSON.stringify(await result.json()) !== '[{"id":1}]') throw Error('Write was not persisted')
"""], capture_output=True, timeout=50)
                return check.returncode == 0, ((OUT/"server.log").read_text(errors="replace") + check.stderr.decode(errors="replace"))[-2600:]
            test = sp.run(["docker","run","-i","--rm","--network=container:"+name,*limits,
                           "-e","BENCH_APP="+task,"-e","BENCH_URL=http://127.0.0.1:3100",
                           "--entrypoint","bash","blank","-c",
                           "cd /tmp && ln -s /deps/node_modules . && cat >browser.spec.mjs && node_modules/.bin/playwright test browser.spec.mjs --reporter=line --workers=1"],
                          input=Path(browser_spec).read_bytes(),
                          stdout=sp.PIPE, stderr=sp.STDOUT, timeout=browser_timeout)
            error = re.sub(r"\x1b\[[0-9;]*m|─+", "", test.stdout.decode(errors="replace"))
            (OUT/"e2e.log").write_text(error)
            return test.returncode == 0, error[:850] + diagnostics()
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
    compact = stack == "vit" and os.getenv("TRIAL_MODE") in ("records", "brief")
    guided = compact and os.getenv("TRIAL_MODE") == "brief"
    generated = {}
    host = HOST[stack]
    required = paths(stack) + ["contract.js"]
    if compact:
        from replay import RECORD_HOST, bindings, sources
        generated = bindings()
        host = RECORD_HOST
        required = sources(stack, True, True)
    for i in range(2):
        payload = ask(task, stack, project, error, compact=compact, guided=guided)
        started = time.monotonic()
        response = api("generate", payload)
        elapsed = round(1000*(time.monotonic()-started))
        text = response["response"]
        row = dict(input=response["prompt_eval_count"], cached=response.get("prompt_eval_cached_count",0), output=response["eval_count"], model_ms=elapsed,
                   reason=response.get("done_reason"), reasoning=bool(response.get("thinking")), passed=False, sha256=hashlib.sha256(text.encode()).hexdigest())
        if row["cached"] or (response.get("thinking") and not payload["think"]):
            raise ValueError("unexpected cache reuse or hidden reasoning")
        if min(row["input"], row["output"]) <= 0:
            raise ValueError("empty usage counters")
        (OUT/f"call-{i}.json").write_text(json.dumps(dict(request=payload, response=text, counters=row),indent=2))
        try:
            files = parse_sources(text, payload["think"])
            allowed = payload.get("format", {}).get("properties", paths(stack) + ["contract.js"])
            if not isinstance(files,dict) or not files or any(k not in allowed or not isinstance(v,str) or not v.strip() for k,v in files.items()):
                raise ValueError("invalid file map")
            project.update(files)
            if set(project) != set(required):
                raise ValueError("missing source files")
            full = {**(NEXT if stack=="next" else START), "host.js":host, **generated, **project}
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
        (OUT/f"{task}-{stack}.json").write_text(json.dumps(dict(task=task,stack=stack,attempts=records,digest=digest,compact=compact,guided=guided)))
        if row["passed"]:
            break


def report():
    rows = [json.loads(p.read_text()) for p in OUT.glob("*/*-*.json") if not p.name.startswith("call-")]
    if len(rows)!=15 or {(r["task"],r["stack"]) for r in rows}!={(t,s) for t in BRIEFS for s in STACKS}:
        raise ValueError("Missing or duplicate run")
    if any(not r["attempts"] or any(a["reasoning"] != REASONING for a in r["attempts"]) for r in rows):
        raise ValueError("mixed or missing reasoning modes")
    if any(r["digest"].removeprefix("sha256:")!=REV for r in rows):
        raise ValueError("mixed models")
    if any(r.get("compact", False) != (r["stack"] == "vit" and os.getenv("TRIAL_MODE") in ("records", "brief")) for r in rows):
        raise ValueError("mixed interfaces")
    if any(r.get("guided", False) != (r["stack"] == "vit" and os.getenv("TRIAL_MODE") == "brief") for r in rows):
        raise ValueError("mixed prompt modes")
    lines = [f"## Empty-project app trial ({MODEL}, mode={os.getenv('TRIAL_MODE', 'json')})", "", "Stack | E2E | Input | Output | Total | Model s | Test s", "--- | ---: | ---: | ---: | ---: | ---: | ---:"]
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
