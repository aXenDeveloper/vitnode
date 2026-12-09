import type React from "react";

/**
 * Records `promise`'s outcome on it as it settles, the way React's `use`
 * reads it: once settled, `use(promise)` returns the value (or throws the
 * error) without suspending. Use it for a lazy import loaded ahead of time.
 */
export const trackPromise = <T>(promise: Promise<T>): React.ReactPromise<T> => {
  void promise.then(
    value => {
      void Object.assign(promise, { status: "fulfilled", value });
    },
    (reason: unknown) => {
      void Object.assign(promise, { reason, status: "rejected" });
    },
  );

  return promise;
};
