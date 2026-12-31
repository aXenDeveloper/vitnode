export interface GenerationQueue {
  isBusy: () => boolean;

  request: () => void;

  settled: () => Promise<void>;
}

export const createGenerationQueue = (
  run: () => Promise<void>,
  onError: (error: unknown) => void,
): GenerationQueue => {
  let chain: Promise<void> = Promise.resolve();
  let queued = false;
  let running = false;

  const request = (): void => {
    // Already waiting: the queued pass has not started reading, so it will see
    // this change too.
    if (queued) return;

    queued = true;
    chain = chain.then(async () => {
      // Cleared before the work, so a change that arrives while this pass is
      // reading queues another one behind it instead of being dropped.
      queued = false;
      running = true;

      try {
        await run();
      } catch (error) {
        onError(error);
      } finally {
        running = false;
      }
    });
  };

  return {
    isBusy: () => queued || running,
    request,
    // Read at call time, so this also waits for a pass queued after an earlier
    // `settled()` was taken.
    settled: async () => {
      // Each pass must finish before the check for another one behind it.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      while (queued || running) await chain;
    },
  };
};
