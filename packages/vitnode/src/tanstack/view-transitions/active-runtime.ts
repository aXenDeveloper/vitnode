import type { LocationChange, PageTransitionRuntime } from "./runtime";

import { PAGE_VIEW_TRANSITION_TYPE } from "./runtime";

let active: PageTransitionRuntime | undefined;

export const setActiveRuntime = (
  runtime: PageTransitionRuntime | undefined,
): void => {
  active = runtime;
};

/** The router asks for these right before the browser captures the old page. */
export const pageViewTransitionTypes = (
  change: LocationChange,
): false | string[] => {
  if (!change.pathChanged) return false;

  return active?.begin(change) ?? [PAGE_VIEW_TRANSITION_TYPE];
};
