import React from "react";

const query = "(prefers-reduced-motion: reduce)";

const subscribe = (notify: () => void) => {
  const media = window.matchMedia(query);
  media.addEventListener("change", notify);

  return () => media.removeEventListener("change", notify);
};

const getSnapshot = () => window.matchMedia(query).matches;
const getServerSnapshot = () => false;

export const useReducedMotion = () =>
  React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
