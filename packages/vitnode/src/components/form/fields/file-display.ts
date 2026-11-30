import React from "react";

/**
 * How a single-file field shows its value: `card` (default) is a file row;
 * `cover` shows an image as a wide 2:1 preview with Replace / Remove on it,
 * and a one-line drop zone while empty.
 */
export type AutoFormFileDisplay = "card" | "cover";

export const AutoFormFileDisplayContext =
  React.createContext<AutoFormFileDisplay>("card");
