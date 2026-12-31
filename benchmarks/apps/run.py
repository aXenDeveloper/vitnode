"""Measure one model call plus a real browser trial. No provider keys required."""
import hashlib
import json
import os
import pathlib
import subprocess
import sys
import time
import urllib.request

ROOT = pathlib.Path(__file__).parent
OUT = pathlib.Path("benchmark-results")
MODEL = "qwen2.5-coder:1.5b"
REVISION = "d7372fd82851"
STACKS = ["next", "tan", "vit"]
TASKS = {
    "booking": (["add", "book", "cancel"],
                "slots(id,slot timestamptz unique,holder text nullable). List id,slot,booked and mine booleans. Staff add future {slot}. Book {id} atomically if empty. Only holder may cancel."),
    "listings": (["add", "approve", "remove"],
                 "ads(id,owner text,title text,price integer,approved boolean default false). Member adds {title},{price}. Only creator and staff see pending ads. List id,title,price,approved,mine. Only staff approve {id}. Only owner removes {id}."),
    "courses": (["add", "enroll", "complete"],
                "courses(id,title text,body text), progress(course int,member text,done bool default false,primary key(course,member)). List id,title,enrolled,completed,body. Only enrolled user or staff can read body. Staff adds {title},{body}. Enroll for course {id}. Only enrolled learner can complete {id}."),
    "tickets": (["add", "reply", "close"],
                "tickets(id,owner text,title text,closed bool default false,replies jsonb default '[]'). User adds {title}. Only owner and staff can list id,title,closed,replies and append reply {body} string for {id}. Only staff may close {id}. No replies after close."),
    "social": (["add", "like", "comment", "hide"],
               "posts(id,body text,hidden bool default false,comments jsonb default '[]',fans text[] default '{}'). User adds {body}. List visible id,body,likes count,liked boolean,comments. Like {id} once. Append comment {body} string for {id}. Only staff may hide {id}."),
}


def request_for(stack, task):
    actions, brief = TASKS[task]
    platform = {
        "next": "Next.js with Supabase PostgreSQL via postgres.js.",
        "tan": "TanStack Start, Hono and Drizzle PostgreSQL.",
        "vit": "VitNode. Native bindings bookings (single seat), courses (enrollment), support (private tickets) implement these exact workflows.",
    }[stack]
    keys = ["list", *actions]
    schema = {"type": "object", "required": keys,
              "properties": {k: {"type": "string"} for k in keys},
              "additionalProperties": False}
    if stack == "vit":
        binding = {"type": "object", "required": ["workflow"],
                   "properties": {"workflow": {"enum": ["bookings", "courses", "support"]}},
                   "additionalProperties": False}
        schema = {"oneOf": [binding, schema]}
    prompt = f"""Platform: {platform}
Implement the backend for the supplied React screen. Return only JSON.
If the platform has a matching native binding, return only the workflow key with that binding name.
Otherwise supply one PostgreSQL statement per JSON key: {', '.join(keys)}.
Use literal placeholders {{uid}} (text current user), {{staff}} (boolean), {{id}} (integer target record)
and the named input placeholders in the requirements, without quotes. Tables already exist, id is serial.
Use SELECT for list and single INSERT/UPDATE/DELETE RETURNING id for mutations. Check permissions
in SQL. Denial must affect zero rows. No functions, no comments, no markdown.
{brief}"""
    return {"model": MODEL, "prompt": prompt, "format": schema, "stream": False,
            "keep_alive": 0, "options": {"seed": 41, "temperature": 0,
                                         "num_ctx": 4096, "num_predict": 900}}


def api(path, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request("http://127.0.0.1:11434/api/" + path,
                                 data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=360) as response:
        return json.load(response)


def counts(response):
    prompt, output = response["prompt_eval_count"], response["eval_count"]
    if any(type(n) is not int or n <= 0 for n in (prompt, output)):
        raise ValueError("Missing or invalid model counters")
    return {"input": prompt, "output": output, "total": prompt + output,
            "cached": response.get("prompt_eval_count_cached"), "reasoning": None}


def exercise(task, stack, mode, source=""):
    container = "trial-" + task + "-" + stack
    command = ["docker", "run", "--rm", "-i", "--name", container,
               "--network", "none", "--cap-drop", "ALL",
               "--security-opt", "no-new-privileges", "--pids-limit", "512",
               "--memory", "3g", "--cpus", "2", "--read-only",
               "--tmpfs", "/tmp:rw,exec,nosuid,size=768m,mode=1777",
               "--shm-size", "512m", "vitnode-app-trial", task, stack, mode]
    started = time.monotonic()
    try:
        job = subprocess.run(command, input=source, text=True, timeout=75,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        output = job.stdout[-4500:]
        if job.returncode:
            # Keep diagnostics as plain JSON, never execute Docker stdout as workflow commands.
            print(json.dumps({"failure": output}), flush=True)
        return {"pass": job.returncode == 0, "exit": job.returncode,
                "ms": round(1000 * (time.monotonic() - started))}
    except subprocess.TimeoutExpired:
        subprocess.run(["docker", "rm", "-f", container], check=False)
        return {"pass": False, "exit": 124, "ms": 75000}


def run(task):
    if task not in TASKS:
        raise ValueError("Unknown task")
    OUT.mkdir(exist_ok=True)
    order = list(TASKS).index(task) % len(STACKS)
    stacks = STACKS[order:] + STACKS[:order]
    records = []

    def save(row):
        print(json.dumps(row), flush=True)
        records.append(row)
        (OUT / f"{task}.json").write_text(json.dumps(records, indent=2))

    # Baseline apps from the previous source-only experiment never enter prompts.
    for stack in stacks:
        save({"task": task, "stack": stack, "mode": "control",
              **exercise(task, stack, "control")})
    digest = next(m["digest"] for m in api("tags")["models"] if m["name"] == MODEL)
    if not digest.removeprefix("sha256:").startswith(REVISION):
        raise ValueError("Model tag changed. Review the revision before rerunning.")
    for stack in stacks:
        request = request_for(stack, task)
        started = time.monotonic()
        result = api("generate", request)
        elapsed = round(1000 * (time.monotonic() - started))
        source = result["response"]
        archive = {"request": request, "response": source}
        (OUT / f"{task}-{stack}.json").write_text(json.dumps(archive, indent=2))
        test = exercise(task, stack, "generated", source)
        save({"task": task, "stack": stack, "mode": "generated",
              "model": MODEL, "digest": digest, "generation_ms": elapsed,
              "source_sha256": hashlib.sha256(source.encode()).hexdigest(),
              "reason": result.get("done_reason"), **counts(result), **test})
    if not all(row["pass"] for row in records if row["mode"] == "control"):
        raise SystemExit("Starter failure. Reject this measurement.")


def report():
    records = [row for task in TASKS for row in json.loads((OUT / f"{task}.json").read_text())]
    expected = {(mode, task, stack) for mode in ("control", "generated")
                for task in TASKS for stack in STACKS}
    if len(records) != len(expected) or {(r["mode"], r["task"], r["stack"]) for r in records} != expected:
        raise ValueError("Missing or duplicate experiment")
    generated = [r for r in records if r["mode"] == "generated"]
    if len({r["digest"] for r in generated}) != 1:
        raise ValueError("Mixed model revisions")
    totals = {}
    lines = ["## AI app benchmark", "", "Stack | Control passed | Model passed | Input | Output | Total",
             "--- | ---: | ---: | ---: | ---: | ---:"]
    for stack in STACKS:
        baseline = sum(r["pass"] for r in records if r["mode"] == "control" and r["stack"] == stack)
        rows = [r for r in generated if r["stack"] == stack]
        total = totals[stack] = sum(r["total"] for r in rows)
        lines.append(f"{stack} | {baseline}/5 | {sum(r['pass'] for r in rows)}/5 | "
                     f"{sum(r['input'] for r in rows)} | {sum(r['output'] for r in rows)} | {total}")
    lines.append("")
    if all(r["pass"] for r in records):
        target = 2 * totals["vit"] <= min(totals["next"], totals["tan"])
        lines.append("50% fewer tokens than both baselines: " + ("yes" if target else "no"))
    else:
        lines.append("No ranking. At least one browser scenario failed. All attempts counted.")
    print("\n".join(lines))
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
            print("\n".join(lines), file=summary)


if __name__ == "__main__":
    report() if sys.argv[1] == "report" else run(sys.argv[1])
