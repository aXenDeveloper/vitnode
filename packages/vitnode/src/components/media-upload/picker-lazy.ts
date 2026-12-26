import React from "react";

/** The Finder and its preview tools load only when a picker is opened. */
export const LazyMediaPicker = React.lazy(async () =>
  import("@/components/media/picker").then(module => ({
    default: module.MediaPicker,
  })),
);
