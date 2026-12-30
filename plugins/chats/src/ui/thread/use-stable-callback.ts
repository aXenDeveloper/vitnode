import React from "react";

/** A callback that never changes and always runs the newest version of `callback`. */
export const useStableCallback = <Args extends unknown[], Result>(
  callback: (...args: Args) => Result,
): ((...args: Args) => Result) => {
  const ref = React.useRef(callback);
  React.useLayoutEffect(() => {
    ref.current = callback;
  });

  return React.useCallback((...args: Args) => ref.current(...args), []);
};
