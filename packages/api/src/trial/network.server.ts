import { Socket } from "node:net";

const REASON = "vitnode check --try opens no connections";

/**
 * Cuts this process off: every connection attempted from now on fails, those
 * that are open keep working. A plugin that calls a service on its own, past
 * the adapters of the API config, then reaches nobody. There is no way back, so
 * it belongs in a process that exists for the trial only.
 */
export const closeNetwork = (): void => {
  Socket.prototype.connect = function refuse(this: Socket) {
    return this.destroy(new Error(REASON));
  };
  globalThis.fetch = Object.assign(
    async () => Promise.reject(new TypeError(REASON)),
    { preconnect: () => undefined },
  );
};
