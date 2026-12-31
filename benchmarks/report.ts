const label = Bun.argv[2];
const path = process.env.RESULTS + "/" + label;
const since = Number(Bun.argv[3]) * 1000;
const read = async (ext: string) =>
  (await Bun.file(path + "." + ext).text())
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
const metrics = await Bun.file(path + ".json").json();
const values = (key: string) => metrics[key]?.values;
const state = await read("state");
const healthy =
  state.length === (process.env.CACHE === "on" ? 3 : 2) &&
  state.every(line => line.endsWith(" 0 false true"));
const runtime = (await read("runtime"))
  .map(line => JSON.parse(line))
  .filter(row => row.at >= since);
const connections = (await read("connections")).map(Number);
const [calls, sqlMs, maxSqlMs] = (await read("sql"))[0].split("|").map(Number);
const counters =
  process.env.CACHE === "on"
    ? Object.fromEntries((await read("redis")).map(line => line.split(":")))
    : {};
const hits = Number(counters.keyspace_hits ?? 0),
  misses = Number(counters.keyspace_misses ?? 0);
const samples = await read("stats");
const containers = Object.fromEntries(
  ["app", "db", "cache"]
    .filter(key => key !== "cache" || process.env.CACHE === "on")
    .map(key => {
      const rows = samples
        .map(line => line.split(/\s+/))
        .filter(([name]) => name.endsWith("-" + key + "-1"));
      if (!rows.length) throw new Error("Missing samples for " + key);
      const cpus = Number(process.env[key.toUpperCase() + "_CPU"]);
      const cpu =
        rows.reduce((sum, row) => sum + parseFloat(row[1]), 0) /
        rows.length /
        cpus;
      const memory = Math.max(...rows.map(row => parseFloat(row[2])));
      return [
        key,
        {
          samples: rows.length,
          cpuPercent: +cpu.toFixed(2),
          peakMemoryPercent: memory,
        },
      ];
    }),
);
const headroom = Object.values(containers).every(
  row => row.cpuPercent < 75 && row.peakMemoryPercent < 80,
);
const window = values("ssr_ms{window:steady}") ? "{window:steady}" : "";
const report = {
  label,
  protocol: 1,
  profile: process.env.PROFILE,
  cache: process.env.CACHE,
  limits: process.env.BENCH_LIMITS,
  warm: process.env.WARM,
  revision: process.env.GITHUB_SHA,
  containers,
  healthy,
  headroom,
  bun: {
    peakRssBytes: Math.max(...runtime.map(row => row.rss)),
    peakHeapBytes: Math.max(...runtime.map(row => row.heapUsed)),
    maxLagMs: Math.max(...runtime.map(row => row.maxLagMs)),
  },
  postgres: {
    calls,
    sqlMs,
    maxSqlMs,
    peakConnections: Math.max(...connections),
  },
  redisHitRatio: hits + misses ? hits / (hits + misses) : null,
  api: values("api_ms" + window),
  ssr: values("ssr_ms" + window),
  rps: values("http_reqs")?.rate,
  failures: values("invalid_response" + window)?.rate,
  rateLimited: values("rate_limited")?.count,
  serverErrors: values("server_errors")?.count,
  sockets: values("ws_sessions")?.count,
  pongRate: values("ws_pong")?.rate,
};
await Bun.write(path + ".report.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (!healthy || !runtime.length || !connections.length)
  throw new Error("Unhealthy lab or incomplete telemetry");
if (!headroom && (label.startsWith("load-") || label.startsWith("soak-")))
  throw new Error("CPU or memory budget exceeded");

export type Report = typeof report;
