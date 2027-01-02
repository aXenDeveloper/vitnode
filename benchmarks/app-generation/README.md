# App generation benchmark

Measures a real coding agent that builds a whole app from an empty folder, once with VitNode and once without. It counts every model call of the session, not only the code that was written.

- `scenarios.json` has the prompts, written the way people write them ("Generate me a forum for Apex Legends with topics, comments and reactions."), the follow-up requests of the same session, and the checks. The checks were written before the first run. `forum` and `bakery` use plugins that exist, and `plugin` asks for a shop in a package of its own, for use on several sites. VitNode was improved while watching agents build all three, so a request nobody prepared for saves less.
- Both arms get the same prompt, database, tools, model and effort. The VitNode arm gets one more line: "Use VitNode. Start with `bun create vitnode-app@canary --help`."
- Each run happens in its own mount and process namespace, so the agent can't see this repository, other runs or earlier results.
- A second model that doesn't know which arm it is looking at opens the finished app in a browser and answers every check with pass or fail, and rates the design from 1 to 5.

```bash
# A registry that serves the packages to test, `npm publish`ed from this repository, and PostgreSQL.
export BENCH_MODEL=<model> BENCH_JUDGE_MODEL=<model>
```

```bash
node run.mjs --arm vitnode --scenario forum --label final --rep 1 --port 4401 --registry http://localhost:4873/
```

```bash
node run.mjs --arm scratch --scenario forum --label final --rep 1 --port 4402 --registry http://localhost:4873/
```

```bash
node judge.mjs /srv/bench/runs/forum-vitnode-final-r1
```

For the `plugin` scenario, a script also reads the finished code and checks that the shop is a separate package the app depends on, that it imports nothing from the app, and that the later requests were added to it:

```bash
node package-check.mjs /srv/bench/runs/plugin-vitnode-final-r1
```

```bash
node report.mjs --name 2027-01 --label final
```

It needs Linux, root (for the namespaces), a signed-in `claude` CLI, Bun and Node.js 22. One forum run from scratch costs a few dollars of model usage at most.

What the numbers mean:

- **Total tokens** is input, cached input and output of every call. An agent sends its whole context with each call, so it is close to calls × context size. Cached input is most of it and the cheapest, which is why cost saves less than tokens.
- **Time** is wall time of the agent, including installs and builds.
- Results are medians. `results/*.json` holds every run, failed checks included, with the plugins and app features each VitNode site was built from (`builtFrom`).
