interface Batch {
  count: number;
  result: Promise<number>;
  started: boolean;
}

/**
 * The first writer starts immediately. Readers arriving while it writes
 * wait for one subsequent atomic increment and receive consecutive counts.
 * An earlier failed write must never replay or discard later increments.
 * @internal Only for a process-owned database, never a request-owned client.
 */
export const createViewBatcher = () => {
  const active = new Map<string, Batch>();

  return async (key: string, write: (amount: number) => Promise<number>) => {
    const current = active.get(key);
    if (current && !current.started) {
      const position = ++current.count;
      const total = await current.result;
      return total - current.count + position;
    }
    if (!current && active.size >= 1024) return await write(1);

    const batch: Batch = {
      count: 1,
      started: false,
      result: Promise.resolve(0),
    };
    const flush = async () => {
      batch.started = true;
      try {
        return await write(batch.count);
      } finally {
        if (active.get(key) === batch) active.delete(key);
      }
    };
    active.set(key, batch);
    batch.result = current ? current.result.then(flush, flush) : flush();
    return (await batch.result) - batch.count + 1;
  };
};
