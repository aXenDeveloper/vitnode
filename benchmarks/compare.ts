import type { Report } from "./report";

export function regressions(before: Report, after: Report) {
  for (const key of [
    "label",
    "profile",
    "cache",
    "limits",
    "warm",
    "protocol",
  ] as const) {
    if (before[key] !== after[key])
      throw new Error("Incompatible benchmark " + key);
  }
  const failures: string[] = [];
  for (const metric of ["api", "ssr"] as const) {
    const baseline = before[metric]?.["p(95)"];
    const current = after[metric]?.["p(95)"];
    if (
      !Number.isFinite(baseline) ||
      !Number.isFinite(current) ||
      baseline <= 0 ||
      current <= 0
    )
      throw new Error("Missing " + metric + " p95");
    const delta = 100 * (current / baseline - 1);
    console.log(
      metric +
        " p95 " +
        baseline.toFixed(1) +
        " → " +
        current.toFixed(1) +
        " ms (" +
        delta.toFixed(1) +
        "%)",
    );
    if (delta > 20 && current - baseline > 5) failures.push(metric);
  }
  return failures;
}

if (import.meta.main) {
  const [before, after] = await Promise.all(
    Bun.argv.slice(2).map(file => Bun.file(file).json()),
  );
  const failed = regressions(before, after);
  if (failed.length)
    throw new Error("Latency regression in " + failed.join(", "));
}
