import React from "react";

import type { ContentFormProps } from "./content-form";

/**
 * The version a save is checked against, and the row the values in the form
 * came from.
 */
export const useContentFormVersion = (data: ContentFormProps["data"]) => {
  const serverVersion =
    typeof data?.version === "number" ? data.version : undefined;
  // The row the values in the form came from. `data` moves on when it is
  // refetched, while a form with unsaved changes stays on this one.
  const [base, setBase] = React.useState({
    row: data,
    version: serverVersion,
  });
  const expectedVersion = base.version;
  const openedRow = serverVersion === undefined ? data : base.row;
  const followServer = () => {
    setBase(current =>
      serverVersion !== undefined &&
      current.version !== undefined &&
      serverVersion > current.version
        ? { row: data, version: serverVersion }
        : current,
    );
  };
  // Each write raises the version by one. Any further, and someone else saved
  // in between: the old version stays, so the next save reports it.
  const followOwnWrite = (version: number | undefined) => {
    if (version === undefined) return;

    setBase(current =>
      current.version === undefined || version === current.version + 1
        ? { ...current, version }
        : current,
    );
  };

  return {
    expectedVersion,
    followOwnWrite,
    followServer,
    openedRow,
    serverVersion,
    setBase,
  };
};
