import React from "react";

/**
 * Whether the keyboard stopped at the message being rendered. Only then are its
 * buttons Tab stops, so a long history does not have to be tabbed through.
 */
export const FocusedRowContext = React.createContext(false);
