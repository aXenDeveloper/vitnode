import React from "react";

/**
 * A message to scroll to, for a thread's `jumpToSequence`. Asking for the same
 * one twice clears it for a moment, so the thread notices again.
 */
export const useJump = (
  initial?: number,
): [number | undefined, (sequence: number) => void] => {
  const [target, setTarget] = React.useState(initial);
  const frame = React.useRef(0);
  React.useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
    },
    [],
  );

  const jump = React.useCallback((sequence: number) => {
    setTarget(undefined);
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      setTarget(sequence);
    });
  }, []);

  return [target, jump];
};
