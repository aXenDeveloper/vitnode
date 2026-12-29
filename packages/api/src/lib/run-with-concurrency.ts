/** Run at most `limit` jobs at once. A signal or stop-on-error cancels siblings
 * on failure and waits for in-flight work before returning to the caller. */
export const runWithConcurrency = async <T>(
  items: readonly T[],
  limit: number,
  run: (item: T, signal: AbortSignal) => Promise<void>,
  signal?: "stop-on-error" | AbortSignal,
): Promise<void> => {
  const failed = new AbortController();
  const scope =
    signal && signal !== "stop-on-error"
      ? AbortSignal.any([signal, failed.signal])
      : failed.signal;
  let next = 0;
  const worker = async () => {
    while (next < items.length && !scope.aborted) {
      const item = items[next++];
      try {
        await run(item, scope);
      } catch (error) {
        if (!signal) throw error;
        failed.abort(error);
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  scope.throwIfAborted();
};
