import { appendFileSync } from "node:fs";

// Keep the runtime probe off the HTTP surface.
let last = performance.now();
let maxLagMs = 0;
setInterval(() => {
  const now = performance.now();
  maxLagMs = Math.max(maxLagMs, now - last - 100);
  last = now;
}, 100).unref();
setInterval(() => {
  const { rss, heapUsed } = process.memoryUsage();
  const sample = { rss, heapUsed, maxLagMs: Math.round(maxLagMs) };
  maxLagMs = 0;
  appendFileSync(
    "/tmp/runtime.ndjson",
    JSON.stringify({ at: Date.now(), ...sample }) + "\n",
  );
}, 1000).unref();
