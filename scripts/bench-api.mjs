// Linux, Node 24. Use a disposable local DB with forum topics (the API starts cron).
// From the repo root after build:plugins: node scripts/bench-api.mjs /path/to/bun src/index.ts
// For AOT pass just the absolute path to the executable. One JSON line per process.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readdirSync, readFileSync } from "node:fs";
import { request, Agent } from "node:http";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { gunzipSync } from "node:zlib";

const [command, ...args] = process.argv.slice(2);
const db = process.env.POSTGRES_URL;
assert(
  command &&
    db &&
    ["localhost", "127.0.0.1", "[::1]"].includes(new URL(db).hostname),
  "Pass the API command and set POSTGRES_URL to a disposable local database",
);
const cwd = new URL("../apps/api/", import.meta.url);
assert(
  !readdirSync(cwd).some(name =>
    /^\.env(?:$|\.(?:local|production)(?:\.local)?$)/.test(name),
  ),
  "Use a clean checkout without local API .env settings",
);
const hz = Number(execFileSync("getconf", ["CLK_TCK"], { encoding: "utf8" }));
const host = "127.0.0.1";
const listener = createServer().listen(0, host);
await once(listener, "listening");
const { port } = listener.address();
await new Promise(resolve => listener.close(resolve));
const agent = new Agent({ keepAlive: true, maxSockets: 8 });
const health = "/api/health";
const feed = "/api/@vitnode/forum/forum/feed?sort=new";

function get(path) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        agent,
        host,
        port,
        path,
        headers: { "accept-encoding": "gzip" },
        signal: AbortSignal.timeout(10000),
      },
      res => {
        const chunks = [];
        res.on("data", chunk => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () =>
          resolve({
            code: res.statusCode,
            encoding: res.headers["content-encoding"],
            body: Buffer.concat(chunks),
          }),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function cpuMs(pid) {
  const stat = readFileSync(`/proc/${pid}/stat`, "utf8")
    .split(") ")
    .at(-1)
    .split(" ");
  return ((Number(stat[11]) + Number(stat[12])) * 1000) / hz;
}

async function batch(path, count, expected) {
  const times = [];
  const cpu = cpuMs(app.pid);
  const start = performance.now();
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let i = 0; i < count / 8; i++) {
        const before = performance.now();
        const { code, body, encoding } = await get(path);
        times.push(performance.now() - before);
        assert.equal(code, 200);
        assert.equal(encoding, expected.encoding);
        assert(
          body.equals(expected.body),
          "Response changed during the benchmark",
        );
      }
    }),
  );
  const duration = performance.now() - start;
  const spent = cpuMs(app.pid) - cpu;
  times.sort((a, b) => a - b);
  return {
    rps: (count * 1000) / duration,
    p95: times[Math.ceil(count * 0.95) - 1],
    cpuMsPerRequest: spent / count,
  };
}

const start = performance.now();
const app = spawn(command, args, {
  cwd,
  stdio: ["ignore", "ignore", "inherit"],
  env: {
    PATH: process.env.PATH,
    HOST: host,
    PORT: String(port),
    NODE_ENV: "production",
    POSTGRES_URL: db,
    // Keep cron callbacks on this server even when another app owns port 3000.
    VITNODE_API_URL: `http://${host}:${port}`,
    CRON_SECRET: randomUUID(),
  },
});
const exit = new Promise(resolve => app.once("close", resolve));
let spawnError;
app.on("error", error => {
  spawnError = error;
});
try {
  let probe;
  while (!probe) {
    try {
      probe = await get(health);
    } catch (error) {
      if (spawnError) throw spawnError;
      if (
        error.code !== "ECONNREFUSED" ||
        app.exitCode !== null ||
        app.signalCode ||
        performance.now() - start > 15000
      )
        throw error;
      await sleep(5);
    }
  }
  const startupMs = performance.now() - start;
  assert.equal(probe.code, 200);
  assert.equal(JSON.parse(probe.body).status, "ok");
  const ready = await get(health + "/ready");
  assert.equal(ready.code, 200);
  assert.equal(JSON.parse(ready.body).status, "ok");
  const sample = await get(feed);
  assert.equal(sample.code, 200);
  assert.equal(
    sample.encoding,
    "gzip",
    "Seed the forum with a page of public topics",
  );
  const page = gunzipSync(sample.body);
  const topics = JSON.parse(page).items.length;
  assert(topics > 0);
  await batch(health, 1000, probe);
  const liveness = await batch(health, 8000, probe);
  // Stay within the production read limit (300/min per process).
  await batch(feed, 48, sample);
  const forum = await batch(feed, 224, sample);
  const status = readFileSync(`/proc/${app.pid}/status`, "utf8");
  const peakMiB = Number(status.match(/VmHWM:\s+(\d+)/)[1]) / 1024;
  console.log(
    JSON.stringify({
      startupMs,
      peakMiB,
      liveness,
      forum,
      topics,
      bytes: page.length,
      sha256: createHash("sha256").update(page).digest("hex"),
      gzip: sample.body.length,
    }),
  );
} finally {
  agent.destroy();
  app.kill();
  const timer = setTimeout(() => app.kill("SIGKILL"), 3000);
  await exit;
  clearTimeout(timer);
}
