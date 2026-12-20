import { describe, expect, it } from "vitest";

import type { SearchProviderApiPlugin } from "./search";

import { searchQueryProvider } from "./search";

const provider = (tagFilters?: boolean) =>
  ({
    capabilities: {
      authorBoost: false,
      facets: true,
      tagFilters,
      timeDecay: false,
    },
    name: "external",
  }) as SearchProviderApiPlugin;
const canonical = { name: "postgres" } as SearchProviderApiPlugin;

describe("searchQueryProvider", () => {
  it.each([
    ["no tag filter", provider(false), {}, "external"],
    ["empty tag filter", provider(false), { tagIds: [] }, "external"],
    [
      "a provider that filters tags",
      provider(true),
      { tagIds: [1] },
      "external",
    ],
    ["a provider that cannot", provider(false), { tagIds: [1] }, "postgres"],
    [
      "a provider that does not say",
      provider(),
      { tagIds: [1, 2] },
      "postgres",
    ],
  ])("%s answers with %s", (_name, configured, params, expected) => {
    expect(searchQueryProvider(configured, params, () => canonical).name).toBe(
      expected,
    );
  });
});
