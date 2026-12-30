import type { PluginManifest } from "@vitnode/api/lib/plugin-manifest";

import { describe, expect, it } from "vitest";

import { buildPlugin } from "./plugin";

const BLOG: PluginManifest<"@acme/blog"> = {
  author: null,
  description: null,
  icon: "newspaper",
  id: "@acme/blog",
  license: null,
  title: "Blog",
  version: "1.0.0",
};

describe("buildPlugin manifest", () => {
  it("takes its plugin id from the manifest", () => {
    const plugin = buildPlugin({ manifest: BLOG });

    expect(plugin.pluginId).toBe("@acme/blog");
    expect(plugin.manifest).toBe(BLOG);
  });

  it("refuses an icon that is not a Phosphor icon name", () => {
    expect(() =>
      buildPlugin({ manifest: { ...BLOG, icon: "./assets/icon.svg" } }),
    ).toThrow(
      /^\[VitNode plugin manifest\] buildPlugin\(\) gives the plugin "@acme\/blog" the icon "\.\/assets\/icon\.svg"/,
    );
  });
});

describe("buildPlugin slots", () => {
  const slot = {
    id: "dock",
    load: async () => Promise.resolve({ default: () => null }),
  };

  it("refuses an id listed twice in one place, but not in two", () => {
    expect(() =>
      buildPlugin({
        layout: { overlays: [slot] },
        manifest: BLOG,
        settings: { privacy: [slot] },
        share: { targets: [slot] },
      }),
    ).not.toThrow();
    expect(() =>
      buildPlugin({ layout: { overlays: [slot, slot] }, manifest: BLOG }),
    ).toThrow(
      '[VitNode plugin] The plugin "@acme/blog" lists the layout overlay "dock" twice.',
    );
  });
});
