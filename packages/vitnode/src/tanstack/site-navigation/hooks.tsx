import { useQuery } from "@tanstack/react-query";
import React from "react";

import type { SiteNavigationModel } from "./resolve";

import {
  siteNavigationQueryOptions,
  type SiteNavigationSnapshot,
} from "./query";

/**
 * The published-menus snapshot of this page: seeded by the server render, or
 * read by the browser once it has hydrated a prerendered page (one request,
 * shared by every menu). `undefined` until either has happened. Universal.
 */
export const useSiteNavigationSnapshot = ():
  | SiteNavigationSnapshot
  | undefined => useQuery(siteNavigationQueryOptions()).data;

/** The attribute every rendered menu link carries: its row id. */
export const NAV_ID_ATTRIBUTE = "data-nav-id";

const focusedNavId = (): null | string => {
  const active = document.activeElement;
  if (!(active instanceof Element)) return null;

  return (
    active.closest(`[${NAV_ID_ATTRIBUTE}]`)?.getAttribute(NAV_ID_ATTRIBUTE) ??
    null
  );
};

const hasNavigationRow = (
  model: Pick<SiteNavigationModel, "bottomBar" | "header">,
  id: string,
): boolean =>
  model.bottomBar.some(item => item.id === id) ||
  model.header.some(
    item => item.id === id || item.items?.some(child => child.id === id),
  );

const subscribeToFocus = (onChange: () => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // After `focusout`, focus lands on its next element in a later task.
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(onChange, 0);
  };
  document.addEventListener("focusin", changed);
  document.addEventListener("focusout", changed);

  return () => {
    clearTimeout(timer);
    document.removeEventListener("focusin", changed);
    document.removeEventListener("focusout", changed);
  };
};
const noFocusedNavId = () => null;

/**
 * Shows `next` as soon as it arrives, unless the visitor is on a menu link
 * the new menus no longer have - focus inside an open dropdown or the mobile
 * menu: then the swap waits until focus moves elsewhere, so a menu never
 * disappears from under the keyboard. Universal.
 */
export const useDeferredSiteNavigation = (
  next: SiteNavigationModel,
): SiteNavigationModel => {
  const focusedId = React.useSyncExternalStore(
    subscribeToFocus,
    focusedNavId,
    noFocusedNavId,
  );
  const [shown, setShown] = React.useState(next);
  const canSwap = focusedId === null || hasNavigationRow(next, focusedId);

  if (shown !== next && canSwap) {
    // Adjusting state while rendering: React re-renders before committing.
    setShown(next);

    return next;
  }

  return shown;
};
