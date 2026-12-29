import { describe, expect, it, vi } from "vitest";

import { fileDocsRoutes } from "./routes";
import { fileDocsSearch } from "./search";

describe("file documentation routes", () => {
  const page = vi.fn(async (path: string) => await Promise.resolve({ path }));
  const preload = vi.fn(async () => await Promise.resolve());
  const routes = fileDocsRoutes({
    collection: async () => await Promise.resolve("collection"),
    index: "dev",
    moved: slug => (slug === "old" ? "dev/start" : undefined),
    page,
    preload,
    redirect: slug => {
      throw new Error(slug);
    },
    staleTime: Infinity,
  });

  it("resolves redirects before fetching files", () => {
    expect(() => routes.index.beforeLoad()).toThrow("dev");
    expect(() =>
      routes.article.beforeLoad({ params: { _splat: "old" } }),
    ).toThrow("dev/start");
    expect(page).not.toHaveBeenCalled();
  });

  it("preloads the selected module for nested paths", async () => {
    const params = { _splat: "dev/start" };
    routes.article.beforeLoad({ params });
    expect(await routes.article.loader({ params })).toEqual({
      path: "dev/start",
    });
    expect(preload).toHaveBeenCalledWith("collection", "dev/start");
    expect(routes.article.staleTime).toBe(Infinity);
  });

  it("skips empty searches and preserves errors from the asset binding", async () => {
    const read = vi.fn(
      async () => await Promise.resolve(new Response(null, { status: 503 })),
    );
    const search = fileDocsSearch(read, { "cache-control": "max-age=300" });
    const empty = await search({ request: new Request("https://example.org") });
    expect(await empty.json()).toEqual([]);
    expect(empty.headers.get("cache-control")).toBe("max-age=300");
    expect(read).not.toHaveBeenCalled();
    const response = await search({
      request: new Request("https://example.org/docs/search?query=start"),
    });
    expect(response.status).toBe(503);
    expect(read).toHaveBeenCalledWith("https://example.org");
  });
});
