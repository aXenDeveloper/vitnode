/** Estimate one-way transit from the round trip, excluding server work.
 * Both client timestamps are monotonic, so wall clock skew cannot extend a test. */
export function estimateDeadline(
  deadline: string,
  serverNow: string,
  start: number,
  received: number,
  processingMs: number,
) {
  const transit = Math.max(0, received - start - processingMs) / 2;
  return received + (Date.parse(deadline) - Date.parse(serverNow)) - transit;
}
