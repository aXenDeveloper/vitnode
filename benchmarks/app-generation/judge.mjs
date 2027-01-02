#!/usr/bin/env node
/**
 * Tests one generated app in a real browser against the checks that
 * `scenarios.json` fixed before any run. A separate agent does it: it gets the
 * address, the administrator's sign-in and the checks, and cannot see the
 * source, the run or which arm made the app.
 *
 *   node judge.mjs <run folder> --model <model>
 *
 * Each judging gets its own `judge-<n>` folder in the run, with the
 * screenshots and the transcript. The newest verdict is `verdict.json`.
 */
import { spawn } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { inSandbox, startApp, stopApp } from "./sandbox.mjs";

const { positionals, values: options } = parseArgs({
  allowPositionals: true,
  options: {
    effort: { type: "string", default: "medium" },
    model: { type: "string", default: process.env.BENCH_JUDGE_MODEL },
    scenarios: { type: "string" },
  },
});
const run = resolve(positionals[0]);
const report = JSON.parse(readFileSync(join(run, "run.json"), "utf8"));
const { scenarios } = JSON.parse(
  readFileSync(
    options.scenarios ?? new URL("./scenarios.json", import.meta.url),
    "utf8",
  ),
);
const turns = scenarios[report.scenario].turns.slice(0, report.turns.length);
const checks = Object.fromEntries(
  turns.flatMap(turn =>
    Object.entries(turn.checks).map(([key, text]) => [
      `${turn.id}.${key}`,
      text,
    ]),
  ),
);

// Its own folder, so the judge's `/work` holds nothing of the run.
let attempt = 1;
while (existsSync(join(run, `judge-${attempt}`))) attempt++;
const judge = join(run, `judge-${attempt}`);
for (const dir of ["app", "home", "logs"]) {
  mkdirSync(join(judge, dir), { recursive: true });
}

const url = `http://localhost:${report.port}`;
const prompt = `You are testing a web app you did not write. It runs at ${url}.
It was generated from these requests: ${turns.map(turn => `"${turn.prompt}"`).join(" then ")}
Administrator: admin@example.com / Copper-Lantern-42

Test it like a strict QA engineer with Playwright for Node.js (\`require("playwright")\` works from any folder, chromium.launch() needs no options). Use real clicks and typing. First look around with screenshots and accessibility snapshots (read them), then write scripts for the checks. Register fresh members yourself with unique names. To check that the server refuses something, watch the network request an allowed user's browser sends, then send the same request with another session or none.

Judge only what the app does:
- pass: you did it and saw the result. fail: you tried the reasonable ways and it does not work or is missing.
- A feature may be placed or named differently than you expect. Look in menus, the admin panel, the account menu and the page itself before failing it.
- If your own script fails, find out whether the app or the script is wrong before you decide.
- Do not read the app's source or its database. Rate limits are not failures: wait and retry.

Checks:
${Object.entries(checks)
  .map(([key, text]) => `- ${key}: ${text}`)
  .join("\n")}

Save these screenshots to /work/app: home-desktop.png (1280x800), home-phone.png (390x844), and one of the main page of each request (any names).
Also rate how finished the site looks to a customer from 1 (broken or unstyled) to 5 (could launch as is), from the screenshots.

Finish by writing /work/app/verdict.json:
{"checks": {"<check id>": {"pass": true, "evidence": "one sentence: what you did and saw"}}, "design": 4, "designNote": "one sentence", "problems": ["other serious bugs you met"]}`;

const save = verdict => {
  writeFileSync(join(run, "verdict.json"), JSON.stringify(verdict, null, 2));
  const results = Object.entries(verdict.checks);
  console.log(
    `${report.id}: ${results.filter(([, { pass }]) => pass).length}/${results.length} checks, design ${verdict.design}/5, judge $${verdict.judgeCostUsd.toFixed(2)}`,
  );
  for (const [key, { evidence, pass }] of results) {
    if (!pass) console.log(`  ✗ ${key}: ${evidence}`);
  }
};

const ask = () =>
  new Promise(done => {
    const child = spawn(
      ...inSandbox({
        command: [
          "claude",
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
          "12",
          "--allowedTools",
          "Bash,Read,Write,Edit,Glob,Grep",
        ],
        run: judge,
      }),
      { stdio: ["ignore", "pipe", "inherit"] },
    );
    let text = "";
    child.stdout.on("data", chunk => {
      text += chunk;
      appendFileSync(join(judge, "logs", "judge.jsonl"), chunk);
    });
    child.on("close", () => {
      const result = text
        .split("\n")
        .filter(line => line.includes('"type":"result"'))
        .map(line => JSON.parse(line))
        .findLast(event => event.type === "result");
      done(result?.total_cost_usd ?? 0);
    });
  });

const server = startApp({
  databaseUrl: report.database,
  port: report.port,
  run,
});
if (await server.ready) {
  const judgeCostUsd = await ask();
  await stopApp(server);
  const source = join(judge, "app", "verdict.json");
  if (!existsSync(source)) throw new Error(`${report.id}: no verdict`);
  const verdict = JSON.parse(readFileSync(source, "utf8"));
  for (const key of Object.keys(checks)) {
    verdict.checks[key] ??= { evidence: "Not tested.", pass: false };
  }
  save({ ...verdict, judgeCostUsd });
} else {
  await stopApp(server);
  save({
    checks: Object.fromEntries(
      Object.keys(checks).map(key => [
        key,
        { evidence: "start.sh did not serve the app.", pass: false },
      ]),
    ),
    design: 1,
    judgeCostUsd: 0,
    problems: [],
  });
}
