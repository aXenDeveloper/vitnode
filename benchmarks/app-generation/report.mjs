#!/usr/bin/env node
/**
 * Turns finished runs into `results/<name>.json` and a Markdown table.
 *
 *   node report.mjs --name final [--runs /srv/bench/runs] [--label ""] [--scratch-label <label>]
 *
 * Both labels can be a list with commas, for runs made at another time.
 * `--scenario` keeps only the named scenarios, also a list with commas.
 *
 * Savings compare medians: 1 - vitnode / scratch. A run counts whether or not
 * it passed, and the checks it passed are printed next to it, so a cheap broken
 * app cannot pass for a saving.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values: options } = parseArgs({
  options: {
    label: { type: "string", default: "" },
    name: { type: "string", default: "latest" },
    scenario: { type: "string" },
    "scratch-label": { type: "string" },
    runs: { type: "string", default: "/srv/bench/runs" },
  },
});

/** The plugins `create-vitnode-app` offers. */
const PLUGINS = ["@vitnode/blog", "@vitnode/forum"];

const METRICS = {
  calls: "Model calls",
  costUsd: "Cost (USD)",
  lines: "Lines written by the agent",
  output: "Output tokens",
  seconds: "Time (s)",
  total: "Total tokens",
};

const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

const read = path => JSON.parse(readFileSync(path, "utf8"));
const SCENARIOS = read(new URL("./scenarios.json", import.meta.url)).scenarios;

/** What a finished VitNode app is made of, apart from the agent's own pages. */
const builtFrom = path => {
  const manifest = join(path, "app/package.json");
  const foldersIn = folder =>
    existsSync(join(path, folder))
      ? readdirSync(join(path, folder), { withFileTypes: true })
          .filter(entry => entry.isDirectory())
          .map(({ name }) => name)
      : [];

  return {
    features: foldersIn("app/src/features"),
    ownPlugins: foldersIn("app/plugins"),
    plugins: existsSync(manifest)
      ? Object.keys(read(manifest).dependencies ?? {}).filter(name =>
          PLUGINS.includes(name),
        )
      : [],
  };
};

const runs = readdirSync(options.runs)
  .map(id => join(options.runs, id))
  .filter(path => existsSync(join(path, "run.json")))
  .map(path => {
    const run = read(join(path, "run.json"));
    const verdict = existsSync(join(path, "verdict.json"))
      ? read(join(path, "verdict.json"))
      : null;

    return {
      arm: run.arm,
      ...(run.arm === "vitnode" ? { builtFrom: builtFrom(path) } : {}),
      checks: verdict?.checks ?? null,
      design: verdict?.design ?? null,
      effort: run.effort,
      id: run.id,
      label: run.label,
      // What package-check.mjs said about a scenario with a package.
      ...(existsSync(join(path, "package-check.json"))
        ? { packageChecks: read(join(path, "package-check.json")).checks }
        : {}),
      rep: run.rep,
      scenario: run.scenario,
      // As it is now: a held-out scenario that was tuned on later is not held out.
      split: SCENARIOS[run.scenario]?.split ?? run.split,
      startedAt: run.startedAt,
      turns: run.turns.map(turn => ({
        calls: turn.modelTurns,
        costUsd: turn.costUsd,
        id: turn.id,
        lines: turn.source.lines,
        output: turn.usage.output,
        seconds: turn.wallMs / 1000,
        starts: turn.starts,
        total: turn.usage.total,
        usage: turn.usage,
      })),
    };
  })
  .filter(
    run =>
      options.scenario === undefined ||
      options.scenario.split(",").includes(run.scenario),
  )
  .filter(run =>
    (run.arm === "scratch"
      ? (options["scratch-label"] ?? options.label)
      : options.label
    )
      .split(",")
      .includes(run.label),
  );

const sum = (run, metric) =>
  run.turns.reduce((total, turn) => total + turn[metric], 0);

const format = (metric, value) => {
  if (metric === "costUsd") return `$${value.toFixed(2)}`;
  if (metric === "total") return `${(value / 1000).toFixed(0)}k`;

  return Math.round(value).toLocaleString("en-US");
};
const saved = (scratch, vitnode) =>
  `${Math.round((1 - vitnode / scratch) * 100)}%`;

const lines = [];
const summary = {};
const scenarios = [...new Set(runs.map(run => run.scenario))].sort();

const table = (title, groups) => {
  lines.push(
    `### ${title}`,
    "",
    "| Metric | From scratch | VitNode | Saved |",
    "| --- | ---: | ---: | ---: |",
  );
  summary[title] = {};
  for (const [metric, name] of Object.entries(METRICS)) {
    const values = ["scratch", "vitnode"].map(arm =>
      median(groups[arm](metric)),
    );
    lines.push(
      `| ${name} | ${format(metric, values[0])} | ${format(metric, values[1])} | ${saved(...values)} |`,
    );
    summary[title][metric] = {
      saved: 1 - values[1] / values[0],
      scratch: values[0],
      vitnode: values[1],
    };
  }
  lines.push("");
};

for (const scenario of scenarios) {
  const arms = { scratch: [], vitnode: [] };
  for (const run of runs) {
    if (run.scenario === scenario) arms[run.arm].push(run);
  }
  if (arms.scratch.length === 0 || arms.vitnode.length === 0) continue;

  table(`${scenario}: all requests`, {
    scratch: metric => arms.scratch.map(run => sum(run, metric)),
    vitnode: metric => arms.vitnode.map(run => sum(run, metric)),
  });
  for (const [index, { id }] of arms.scratch[0].turns.entries()) {
    const at = list => metric =>
      list.filter(run => run.turns[index]).map(run => run.turns[index][metric]);
    table(`${scenario}: ${index + 1}. ${id}`, {
      scratch: at(arms.scratch),
      vitnode: at(arms.vitnode),
    });
  }
}

lines.push(
  "### Every run",
  "",
  "| Run | Model calls | Total tokens | Output | Cost | Time (s) | Checks | Design | Plugins | Features | Own plugins |",
  "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |",
);
for (const run of runs) {
  const checks = run.checks ? Object.values(run.checks) : null;
  lines.push(
    `| ${run.id} | ${sum(run, "calls")} | ${format("total", sum(run, "total"))} | ${format("output", sum(run, "output"))} | ${format("costUsd", sum(run, "costUsd"))} | ${format("seconds", sum(run, "seconds"))} | ${checks ? `${checks.filter(({ pass }) => pass).length}/${checks.length}` : "not judged"} | ${run.design ?? "–"} | ${run.builtFrom?.plugins.join(", ") || "–"} | ${run.builtFrom?.features.join(", ") || "–"} | ${run.builtFrom?.ownPlugins.join(", ") || "–"} |`,
  );
}

const out = new URL("./results/", import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(
  new URL(`${options.name}.json`, out),
  `${JSON.stringify({ runs, summary }, null, 2)}\n`,
);
console.log(lines.join("\n"));
