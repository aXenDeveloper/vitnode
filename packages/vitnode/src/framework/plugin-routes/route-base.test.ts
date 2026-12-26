import { describe, expect, it } from "vitest";

import { generatePluginRoutesSource } from "./generate";
import { routeDeclarationsFromRoutesModule } from "./resolve";

describe("plugin route mount points", () => {
  const routes = [{ path: "/docs" }];
  const plugin = {
    routes,
    createRoutes: (base: string) => [{ path: base }],
  };

  it("uses the same custom base when validating and importing routes", () => {
    const specifier = "@vitnode/docs/routes";
    expect(
      routeDeclarationsFromRoutesModule(plugin, specifier, "/help"),
    ).toEqual([{ path: "/help" }]);
    const source = generatePluginRoutesSource([
      { pluginId: "@vitnode/docs", specifier, routeBase: "/help" },
    ]);
    expect(source).toContain("createRoutes as pluginRoutes0");
    expect(source).toContain("routes: pluginRoutes0('/help')");
  });

  it("leaves static declarations intact and rejects unsupported mounts", () => {
    expect(routeDeclarationsFromRoutesModule(plugin, "plugin/routes")).toBe(
      routes,
    );
    expect(() =>
      routeDeclarationsFromRoutesModule({ routes }, "plugin/routes", "/help"),
    ).toThrow("createRoutes");
  });
});
