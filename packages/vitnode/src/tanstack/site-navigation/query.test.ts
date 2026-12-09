import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import type { SiteNavigationSnapshot } from "./query";

import {
  newerSiteNavigationSnapshot,
  seedSiteNavigation,
  SITE_NAVIGATION_CLIENT_STALE_TIME,
  siteNavigationQueryKey,
  siteNavigationStaleTime,
} from "./query";

const snapshot = (
  revision: null | number,
  source: SiteNavigationSnapshot["source"] = "client",
): SiteNavigationSnapshot => ({
  navigation: revision === null ? null : { mode: "inherit", revision },
  source,
});

describe("newerSiteNavigationSnapshot", () => {
  it.each([
    [
      "an older revision over a newer one",
      snapshot(3),
      snapshot(2),
      snapshot(3),
    ],
    [
      "a failed read over published menus",
      snapshot(3),
      snapshot(null, "unavailable"),
      snapshot(3),
    ],
    [
      "the config fallback over published menus",
      snapshot(3),
      snapshot(null, "static"),
      snapshot(3),
    ],
  ])("keeps the current snapshot against %s", (_, current, incoming, kept) => {
    expect(newerSiteNavigationSnapshot(current, incoming)).toEqual(kept);
  });

  it.each([
    ["a newer revision", snapshot(3, "server"), snapshot(4)],
    ["the same revision read again", snapshot(3, "server"), snapshot(3)],
    [
      "any read over the config fallback",
      snapshot(null, "static"),
      snapshot(1),
    ],
    ["anything over nothing", undefined, snapshot(null, "unavailable")],
  ])("takes %s", (_, current, incoming) => {
    expect(newerSiteNavigationSnapshot(current, incoming)).toBe(incoming);
  });
});

describe("siteNavigationStaleTime", () => {
  it.each([
    ["a server render", snapshot(1, "server"), Number.POSITIVE_INFINITY],
    [
      "a browser read",
      snapshot(1, "client"),
      SITE_NAVIGATION_CLIENT_STALE_TIME,
    ],
    ["a prerendered page", snapshot(null, "static"), 0],
    ["a failed server read", snapshot(null, "unavailable"), 0],
    ["no data", undefined, 0],
  ])("for %s", (_, data, staleTime) => {
    expect(siteNavigationStaleTime(data)).toBe(staleTime);
  });
});

describe("seedSiteNavigation", () => {
  it("never replaces newer cached menus with an older seed", () => {
    const queryClient = new QueryClient();
    seedSiteNavigation(queryClient, snapshot(5));
    seedSiteNavigation(queryClient, snapshot(4, "server"));

    expect(queryClient.getQueryData(siteNavigationQueryKey)).toEqual(
      snapshot(5),
    );
  });
});
