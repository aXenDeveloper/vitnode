import { FEATURES_PLUGIN_ID } from "@vitnode/api/features/plugin-id";
import { afterEach, describe, expect, it } from "vitest";

import { setAppFeatureLinks, withAppFeatureLinks } from "./app-features";

const link = (id: string, inHeader = true) => ({
  inHeader,
  item: { href: `/${id}`, icon: () => null, id, title: id },
});
const added = (itemId: string) => ({
  item: { itemId, pluginId: FEATURES_PLUGIN_ID },
});

afterEach(() => {
  setAppFeatureLinks([]);
});

describe("withAppFeatureLinks", () => {
  it("returns the configured menus untouched in an app without features", () => {
    const config = { header: [] };

    expect(withAppFeatureLinks(config)).toBe(config);
    expect(withAppFeatureLinks(undefined)).toBeUndefined();
  });

  it("adds them before the page about everything", () => {
    setAppFeatureLinks([link("ideas")]);
    const discover = { href: "/discover", title: "Discover" };

    expect(withAppFeatureLinks({ header: [discover] })?.header).toEqual([
      added("ideas"),
      discover,
    ]);
  });

  it("adds the links the header doesn't have yet, after the configured ones", () => {
    setAppFeatureLinks([link("ideas"), link("votes"), link("hidden", false)]);
    const config = { header: [{ href: "/votes", title: "Votes" }] };

    const merged = withAppFeatureLinks(config);

    expect(merged?.header).toEqual([...config.header, added("ideas")]);
    // The header compares it between renders.
    expect(withAppFeatureLinks(config)).toBe(merged);
  });
});
