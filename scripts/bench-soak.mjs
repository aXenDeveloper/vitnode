// Linux, Node 24. Use only a disposable local DB. See scripts/bench-soak.md.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

const idleOnly = process.argv[2] === "--idle-only";
const [mode, command, ...args] = process.argv.slice(idleOnly ? 3 : 2);
assert(
  ["api", "ssr"].includes(mode) && command,
  "Expected api|ssr command [args...]",
);
const db = process.env.POSTGRES_URL;
assert(
  db && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(db).hostname),
  "Point POSTGRES_URL at a disposable local database",
);
const web = mode === "ssr";
const cwd = new URL(web ? "../apps/demo/" : "../apps/api/", import.meta.url);
assert(
  !readdirSync(cwd).some(name =>
    /^\.env(?:$|\.(?:local|production)(?:\.local)?$)/.test(name),
  ),
  "Use a clean checkout without local .env settings",
);
const hz = Number(execFileSync("getconf", ["CLK_TCK"], { encoding: "utf8" }));
const host = "127.0.0.1";
const listener = createServer().listen(0, host);
await once(listener, "listening");
const { port } = listener.address();
await new Promise(resolve => listener.close(resolve));
const origin = "http://localhost:" + port;
const url = "http://" + host + ":" + port;
const app = spawn(command, args, {
  cwd,
  stdio: ["ignore", "ignore", "inherit"],
  env: {
    PATH: process.env.PATH,
    HOST: host,
    PORT: String(port),
    NODE_ENV: "production",
    POSTGRES_URL: db,
    VITNODE_WEB_URL: origin,
    VITNODE_API_URL: origin,
    CRON_SECRET: randomUUID(),
  },
});
const closed = new Promise(resolve => app.once("close", resolve));
let spawnError;
app.on("error", err => {
  spawnError = err;
});
function stop() {
  app.kill();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);

function snapshot() {
  const stat = readFileSync(`/proc/${app.pid}/stat`, "utf8")
    .split(") ")
    .at(-1)
    .split(" ");
  const status = readFileSync(`/proc/${app.pid}/status`, "utf8");
  return {
    time: performance.now(),
    cpuMs: ((Number(stat[11]) + Number(stat[12])) * 1000) / hz,
    rssMiB: Number(status.match(/VmRSS:\s+(\d+)/)[1]) / 1024,
    peakMiB: Number(status.match(/VmHWM:\s+(\d+)/)[1]) / 1024,
  };
}

async function get(path) {
  const res = await fetch(url + path, {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { "accept-encoding": "gzip" },
  });
  const body = await res.text();
  assert.equal(res.status, 200);
  return { body, cache: res.headers.get("x-vitnode-cache") };
}

let fingerprint;
async function request() {
  const { body, cache } = await get(
    web ? "/forum?sort=new" : "/api/@vitnode/forum/forum/feed?sort=new",
  );
  let content = body;
  if (web) {
    assert.equal(cache, "BYPASS");
    assert(body.includes("</html>"));
    const links = [...body.matchAll(/href="(\/forum\/topics\/[^"#]+)"/g)].map(
      m => m[1],
    );
    assert(links.length > 0, "Missing server-rendered topics");
    content = JSON.stringify(links);
  } else {
    assert(JSON.parse(body).items.length > 0, "Empty forum");
  }
  const hash = createHash("sha256").update(content).digest("hex");
  fingerprint ??= hash;
  assert.equal(hash, fingerprint, "Forum changed");
}

async function phase(name, seconds, rate = 0) {
  const start = snapshot();
  const latency = [];
  const samples = [start.rssMiB];
  let prev = start;
  for (let second = 0; second < seconds; second += 10) {
    for (let i = 0; i < 10 * rate; i++) {
      const target = start.time + (second + i / rate) * 1000;
      await sleep(Math.max(0, target - performance.now()));
      const before = performance.now();
      await request();
      latency.push(performance.now() - before);
    }
    await sleep(
      Math.max(0, start.time + (second + 10) * 1000 - performance.now()),
    );

    const now = snapshot();
    samples.push(now.rssMiB);
    console.log(
      JSON.stringify({
        name,
        second: second + 10,
        elapsed: now.time - start.time,
        rssMiB: now.rssMiB,
        cpuMs: now.cpuMs - prev.cpuMs,
        requests: latency.length,
      }),
    );
    prev = now;
  }
  const end = snapshot();
  const elapsed = end.time - start.time;
  const cpuMs = end.cpuMs - start.cpuMs;
  const ordered = latency.toSorted((a, b) => a - b);
  console.log(
    JSON.stringify({
      phase: name,
      elapsed,
      cpuMs,
      cpuPercent: (100 * cpuMs) / elapsed,
      rssStart: start.rssMiB,
      rssEnd: end.rssMiB,
      meanRSS: samples.reduce((a, b) => a + b) / samples.length,
      peakMiB: end.peakMiB,
      requests: latency.length,
      ...(rate && {
        fingerprint,
        firstMs: latency[0],
        cpuPerRequest: cpuMs / latency.length,
        p50: ordered[Math.ceil(ordered.length * 0.5) - 1],
        p95: ordered[Math.ceil(ordered.length * 0.95) - 1],
        p99: ordered[Math.ceil(ordered.length * 0.99) - 1],
      }),
    }),
  );
}
try {
  const start = performance.now();
  while (true) {
    try {
      const { body } = await get("/api/health/ready");
      assert.equal(JSON.parse(body).status, "ok");
      break;
    } catch (err) {
      if (spawnError) throw spawnError;
      if (
        err.cause?.code !== "ECONNREFUSED" ||
        app.exitCode !== null ||
        app.signalCode ||
        performance.now() - start > 20000
      )
        throw err;
      await sleep(50);
    }
  }
  await phase("idle", idleOnly ? 900 : 300);
  if (!idleOnly) {
    await phase("load", 1200, web ? 0.4 : 4);
    await phase("recovery", 300);
  }
} finally {
  stop();
  const timer = setTimeout(() => app.kill("SIGKILL"), 3000);
  await closed;
  clearTimeout(timer);
}
