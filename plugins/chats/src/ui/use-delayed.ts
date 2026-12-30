import React from "react";

const DELAY_MS = 300;

/** The value once it has not changed for a moment, so typing does not send a request per letter. */
export const useDelayed = <Value>(value: Value): Value => {
  const [delayed, setDelayed] = React.useState(value);
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDelayed(value);
    }, DELAY_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [value]);

  return delayed;
};
