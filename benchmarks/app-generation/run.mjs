#!/usr/bin/env node
/**
 * Generates one app with a real coding agent, from an empty folder, and meters
 * every model call. See README.md.
 *
 *   node run.mjs --arm vitnode --scenario forum --rep 1 [--out <dir>]
 *
 * Needs Linux, root (namespaces hide the repository and other runs from the
 * agent), a signed-in `claude` CLI and PostgreSQL.
 */
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { inSandbox, startApp, stopApp } from "./sandbox.mjs";
import { countAuthored } from "./source.mjs";

const { values: options } = parseArgs({
  options: {
    arm: { type: "string" },
    "budget-usd": { type: "string", default: "25" },
    effort: { type: "string", default: "medium" },
    label: { type: "string", default: "" },
    model: { type: "string", default: process.env.BENCH_MODEL },
    scenarios: { type: "string" },
    out: { type: "string", default: "/srv/bench/runs" },
    port: { type: "string" },
    registry: { type: "string", default: "http://localhost:4873/" },
    rep: { type: "string", default: "1" },
    scenario: { type: "string" },
    turns: { type: "string", default: "9" },
  },
});

if (!options.model) throw new Error("Pass --model or set BENCH_MODEL.");

const spec = JSON.parse(
  readFileSync(
    options.scenarios ?? new URL("./scenarios.json", import.meta.url),
    "utf8",
  ),
);
const scenario = spec.scenarios[options.scenario];
const arm = spec.arms[options.arm];
if (!scenario || arm === undefined) {
  throw new Error("Pass --arm vitnode|scratch and a --scenario.");
}

const id = [options.scenario, options.arm, options.label, `r${options.rep}`]
  .filter(Boolean)
  .join("-");
const run = resolve(options.out, id);
if (existsSync(run)) throw new Error(`${run} exists. Pick another --rep.`);
const app = join(run, "app");
const logs = join(run, "logs");
for (const dir of [app, logs, join(run, "home")]) {
  mkdirSync(dir, { recursive: true });
}
writeFileSync(join(run, "home", ".npmrc"), `registry=${options.registry}\n`);

const port = Number(options.port ?? 4100 + Math.floor(Math.random() * 800));
const database = `bench_${id.replaceAll(/[^a-z0-9]/g, "_")}`;
const databaseUrl = `postgresql://${database}:bench@localhost:5432/${database}`;
const sql = statement =>
  execFileSync(
    "psql",
    [
      process.env.BENCH_ADMIN_URL ??
        "postgresql://bench:bench@localhost:5432/postgres",
      "-qc",
      statement,
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
sql(`drop database if exists ${database} with (force)`);
sql(`drop role if exists ${database}`);
sql(`create role ${database} login password 'bench'`);
sql(`create database ${database} owner ${database}`);

const fill = text =>
  text.replace("{{DATABASE_URL}}", databaseUrl).replace("{{PORT}}", port);

const session = randomUUID();

/** One `claude -p` call. Resolves with the final result event. */
const ask = ({ prompt, resume, turn }) =>
  new Promise((done, fail) => {
    const log = join(logs, `${turn}.jsonl`);
    const args = [
      "-p",
      prompt,
      "--output-format",
      "stream-json",
      "--verbose",
      "--model",
      options.model,
      "--effort",
      options.effort,
      "--strict-mcp-config",
      "--max-budget-usd",
      options["budget-usd"],
      "--allowedTools",
      "Bash,Read,Write,Edit,Glob,Grep,WebFetch,WebSearch,Skill,Task,Agent,TodoWrite",
      ...(resume ? ["--resume", session] : ["--session-id", session]),
    ];
    const started = Date.now();
    const child = spawn(...inSandbox({ command: ["claude", ...args], run }), {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let buffer = "";
    let result;
    const tools = {};
    child.stdout.on("data", chunk => {
      appendFileSync(log, chunk);
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.type === "result") result = event;
        if (event.type !== "assistant") continue;
        for (const block of event.message.content) {
          if (block.type !== "tool_use") continue;
          tools[block.name] = (tools[block.name] ?? 0) + 1;
        }
      }
    });
    child.stderr.on("data", chunk => {
      appendFileSync(join(logs, `${turn}.err`), chunk);
    });
    child.on("close", code => {
      if (!result) {
        fail(new Error(`${id}/${turn}: claude exited with ${code}`));
        return;
      }
      done({ result, tools, wallMs: Date.now() - started });
    });
  });

const usageOf = result => {
  const total = {
    cacheRead: 0,
    cacheWrite: 0,
    input: 0,
    output: 0,
  };
  // Every model the session used, so a helper model is never left out.
  for (const usage of Object.values(result.modelUsage)) {
    total.input += usage.inputTokens;
    total.output += usage.outputTokens;
    total.cacheRead += usage.cacheReadInputTokens;
    total.cacheWrite += usage.cacheCreationInputTokens;
  }

  return {
    ...total,
    total: total.input + total.output + total.cacheRead + total.cacheWrite,
  };
};

/** `claude --resume` reports the whole session so far, so a turn is the difference. */
const difference = (now, before) =>
  Object.fromEntries(
    Object.entries(now).map(([key, value]) => [
      key,
      value - (before?.[key] ?? 0),
    ]),
  );

const report = {
  arm: options.arm,
  database: databaseUrl,
  effort: options.effort,
  id,
  label: options.label,
  model: options.model,
  port,
  rep: Number(options.rep),
  scenario: options.scenario,
  split: scenario.split,
  startedAt: new Date().toISOString(),
  turns: [],
};

let before;
for (const [index, turn] of scenario.turns
  .slice(0, Number(options.turns))
  .entries()) {
  const prompt = [
    turn.prompt,
    ...(index === 0 ? [arm, fill(spec.environment)] : [spec.followUp]),
  ]
    .filter(Boolean)
    .join("\n\n");
  const { result, tools, wallMs } = await ask({
    prompt,
    resume: index > 0,
    turn: turn.id,
  });

  // A short health check outside the clock. The judge does the real test.
  const server = startApp({ databaseUrl, port, run });
  const starts = await server.ready;
  await stopApp(server);

  const spent = {
    ...usageOf(result),
    costUsd: result.total_cost_usd,
  };
  const { costUsd, ...usage } = difference(spent, before);
  before = spent;

  report.turns.push({
    apiMs: result.duration_api_ms,
    costUsd,
    error: result.is_error ? result.subtype : undefined,
    id: turn.id,
    modelTurns: result.num_turns,
    source: countAuthored(app, logs, turn.id),
    starts,
    tools,
    usage,
    wallMs,
  });
  writeFileSync(join(run, "run.json"), JSON.stringify(report, null, 2));
  const last = report.turns.at(-1);
  console.log(
    `${id}/${turn.id}: ${Math.round(last.usage.total / 1000)}k tokens, ${last.usage.output} output, $${last.costUsd.toFixed(2)}, ${Math.round(wallMs / 1000)}s, starts=${starts}`,
  );
  if (result.is_error) break;
}

if (!existsSync(join(app, "start.sh"))) console.log(`${id}: no start.sh`);
cpSync(join(run, "run.json"), join(logs, "run.json"));
rmSync(join(run, "home", ".bun"), { force: true, recursive: true });
