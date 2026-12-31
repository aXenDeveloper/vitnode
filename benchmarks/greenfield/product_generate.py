"""One cold local request for a complete application, with the exact request archived."""
from pathlib import Path
import hashlib
import json
import sys
import time

from trial import MODEL, REV, OUT, api, paths

SPEC = json.loads(Path(__file__).with_name("product-prompts.json").read_text())


def files(stack):
    if stack=="compact":
        return ["schema.sql","api.js","view.jsx"]
    if stack not in SPEC["stacks"]:
        raise ValueError("Unknown stack")
    return ["schema.sql","api.js","view.jsx"] if stack in ("fast", "lean") else paths(stack)


def request(task, stack):
    keys = files(stack)
    return {
        "model": MODEL, "think": False, "stream": False, "keep_alive": 0,
        "prompt": "\n".join([SPEC["tasks"][task], SPEC["common"], SPEC["stacks"][stack]]),
        "format": {"type": "object", "required": keys, "additionalProperties": False,
                   "properties": {name: {"type": "string"} for name in keys}},
        "options": {"seed": 41, "temperature": 0, "num_ctx": 12288, "num_predict": 4096},
    }


def main(task, stack):
    opts = request(task, stack)
    digest = next(m["digest"] for m in api("tags")["models"] if m["name"] == MODEL)
    if digest.removeprefix("sha256:") != REV:
        raise ValueError("Model changed")
    OUT.mkdir(exist_ok=True)
    start = time.monotonic()
    res = api("generate", opts)
    raw = res["response"]
    usage = dict(task=task, stack=stack, model=MODEL, digest=digest,
                 model_ms=round((time.monotonic()-start)*1000),
                 input=res["prompt_eval_count"], output=res["eval_count"],
                 cached=res.get("prompt_eval_cached_count", 0), reason=res.get("done_reason"),
                 sha256=hashlib.sha256(raw.encode()).hexdigest())
    if res.get("thinking") or usage["cached"] or min(usage["input"], usage["output"]) <= 0:
        raise ValueError("Invalid accounting")
    usage["total"] = usage["input"] + usage["output"]
    print(json.dumps(usage), flush=True)
    (OUT/"usage.json").write_text(json.dumps(usage, indent=2))
    (OUT/"request.json").write_text(json.dumps(opts, indent=2))
    (OUT/"app.json").write_text(raw)


if __name__ == "__main__":
    main(*sys.argv[1:])
