// Keep the runtime probe off the HTTP surface.
let last = performance.now();
let maxLagMs = 0;
setInterval(() => {
  const now = performance.now();
  maxLagMs = Math.max(maxLagMs, now - last - 100);
  last = now;
}, 100).unref();
setInterval(async () => {
  const { rss, heapUsed } = process.memoryUsage();
  const sample = { rss, heapUsed, maxLagMs: Math.round(maxLagMs) };
  maxLagMs = 0;
  await Bun.write("/tmp/runtime.json", JSON.stringify(sample));
}, 1000).unref();
