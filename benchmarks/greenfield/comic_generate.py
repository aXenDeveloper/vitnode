"""Meter one complete, unassisted generation. Never load a solution or run model code."""
from pathlib import Path
import hashlib
import json
import os
import sys
import time

from trial import MODEL, REV, STACKS, OUT, api, paths


def names(stack):
    if stack == "short":
        return ["schema.json", "rules.js", "view.jsx"]
    if stack not in STACKS:
        raise ValueError("Invalid stack")
    return ["schema.json" if stack == "vit" else "schema.sql", *paths(stack)[1:]]


def request(stack):
    spec = json.loads(Path(__file__).with_name("comic_prompt.json").read_text())
    keys = names(stack)
    derived = stack == "short" and os.getenv("COMIC_SCHEMA") == "derived"
    guide = spec["derived"] if derived else spec["stack"][stack]
    return {
        "model": MODEL, "think": False, "stream": False, "keep_alive": 0,
        "prompt": spec["common"] + "\n" + guide,
        "format": {"type": "object", "required": keys, "additionalProperties": False,
                   "properties": {name: {"type": "string"} for name in keys}},
        "options": {"seed": 41, "temperature": 0, "num_ctx": 12288, "num_predict": 4608},
    }


def main(stack):
    opts = request(stack)
    digest = next(m["digest"] for m in api("tags")["models"] if m["name"] == MODEL)
    if digest.removeprefix("sha256:") != REV:
        raise ValueError("Model changed")
    OUT.mkdir(exist_ok=True)
    start = time.monotonic()
    res = api("generate", opts)
    raw = res["response"]
    usage = dict(stack=stack, model=MODEL, digest=digest, model_ms=round((time.monotonic()-start)*1000),
                 input=res["prompt_eval_count"], output=res["eval_count"], cached=res.get("prompt_eval_cached_count", 0),
                 reason=res.get("done_reason"), sha256=hashlib.sha256(raw.encode()).hexdigest())
    if res.get("thinking") or usage["cached"] or min(usage["input"], usage["output"]) <= 0:
        raise ValueError("Invalid accounting")
    usage["total"] = usage["input"] + usage["output"]
    print(json.dumps(usage), flush=True)
    (OUT/"usage.json").write_text(json.dumps(usage, indent=2))
    (OUT/"request.json").write_text(json.dumps(opts, indent=2))
    (OUT/"comics.json").write_text(raw)


if __name__ == "__main__":
    main(sys.argv[1])
