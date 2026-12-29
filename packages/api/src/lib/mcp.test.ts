import { describe, expect, it } from "vitest";

import { manifest } from "../manifest";
import { canUseMcp, mcpCatalog } from "./mcp";
import { buildModule } from "./module";
import { buildApiPlugin } from "./plugin";
import { buildRoute } from "./route";

describe("MCP access", () => {
  it("uses explicit grants and secondary membership", () => {
    expect(canUseMcp([1, 7], [7], true)).toBe(true);
    expect(canUseMcp([1], [7], true)).toBe(false);
    expect(canUseMcp([7], [7], undefined)).toBe(false);
    expect(canUseMcp([7], [7], { roles: [4] })).toBe(false);
    expect(canUseMcp([7, 4], [7], { roles: [4] })).toBe(true);
    expect(canUseMcp([7], [], true)).toBe(false);
  });

  it("only lists opted-in routes", () => {
    const pluginId = "@example/news";
    const route = (path: string, mcp?: boolean) =>
      buildRoute({
        pluginId,
        mcp,
        route: {
          method: "get",
          path,
          responses: { 200: { description: "OK" } },
        },
        handler: () => new Response(null),
      });
    const mod = buildModule({
      pluginId,
      name: "posts",
      routes: [route("/private"), route("/latest", true)],
    });
    const plugin = buildApiPlugin({
      manifest: { ...manifest, id: pluginId, version: "1.0.0" },
      modules: [mod],
    });
    expect(mcpCatalog([plugin]).map(item => item.name)).toEqual([
      "example.news.posts.latest",
    ]);
  });
});
