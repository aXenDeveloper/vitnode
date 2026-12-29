import { useSyncExternalStore } from "react";

import type { EditorPreviewDevice } from "../context";

const PHONE = "(width < 48rem)";
const TABLET = "(width < 64rem)";

const subscribe = (onChange: () => void) => {
  const queries = [PHONE, TABLET].map(query => window.matchMedia(query));
  for (const query of queries) query.addEventListener("change", onChange);

  return () => {
    for (const query of queries) query.removeEventListener("change", onChange);
  };
};

const getSnapshot = (): EditorPreviewDevice => {
  if (window.matchMedia(PHONE).matches) return "phone";

  return window.matchMedia(TABLET).matches ? "tablet" : "desktop";
};

/** The preview size closest to this screen. `desktop` during SSR. */
export const useScreenDevice = (): EditorPreviewDevice =>
  useSyncExternalStore(subscribe, getSnapshot, () => "desktop");
