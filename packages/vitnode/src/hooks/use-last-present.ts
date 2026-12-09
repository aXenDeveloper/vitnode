import React from "react";

/**
 * The last non-null `value`. Lets a dialog opened for one item keep that item
 * while it animates closed: drive `open` from `value !== null` and render the
 * content from the returned value, instead of unmounting the dialog the moment
 * `value` turns `null` (which skips its exit animation).
 */
export const useLastPresent = <T>(value: null | T): null | T => {
  const [last, setLast] = React.useState(value);
  if (value !== null && value !== last) setLast(value);

  return value ?? last;
};
