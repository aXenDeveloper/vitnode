import { afterEach, describe, expect, it, vi } from "vitest";

import type { VitNodeServerConfig } from "@/vitnode.config";

import type { RedirectRule } from "./types";

import { generateMigrationRedirects } from "./index";
import { withRedirects } from "./server";

const topic = { plugin: "@vitnode/forum", content: "topics" };
const config: VitNodeServerConfig["config"] = {
  i18n: {
    defaultLocale: "en",
    locales: [
      { code: "en", name: "English" },
      { code: "pl", name: "Polski" },
    ],
    routePaths: { pl: { "/new/:slug": "/nowe/:slug" } },
  },
  metadata: { title: "Test" },
  plugins: [],
};
const setup = (
  redirects: RedirectRule[],
  delivery = () =>
    Response.json({
      canonicalInternalPath: "/forum/topics/42-current",
      locale: null,
    }),
) => {
  const render = vi.fn((request: Request) =>
    new URL(request.url).pathname.startsWith("/api/@vitnode/forum/")
      ? delivery()
      : new Response("rendered"),
  );
  const server = withRedirects(
    { fetch: render },
    { config: { config, redirects } },
  );
  return {
    render,
    request: async (path: string, method = "GET") =>
      await server.fetch(
        new Request(new URL(path, "https://example.org"), {
          method,
          headers: { cookie: "session=test", authorization: "Bearer example" },
        }),
      ),
  };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("server redirects", () => {
  it("keeps the original entry when disabled", () => {
    const entry = { fetch: () => new Response() };
    expect(withRedirects(entry, { config: { config } })).toBe(entry);
    expect(withRedirects(entry, { config: { config, redirects: [] } })).toBe(
      entry,
    );
  });

  it("orders exact paths, query matches and patterns without rendering", async () => {
    const { request, render } = setup([
      { source: "/old/:slug", destination: "/new/:slug", permanent: true },
      { source: "/old/home", destination: "/" },
      {
        source: "/old/home",
        query: { view: "topic", t: ":id" },
        destination: "/topic/:id",
        status: 301,
      },
    ]);
    const result = await request("/old/home/?view=topic&t=7&secret=1", "HEAD");
    expect(result.status).toBe(301);
    expect(result.headers.get("location")).toBe("/topic/7");
    expect(result.body).toBeNull();
    expect((await request("/old/home")).status).toBe(307);
    const localized = await request("/pl/old/za%C5%BC%C3%B3%C5%82%C4%87");
    expect(localized.status).toBe(308);
    expect(localized.headers.get("location")).toBe(
      "/pl/nowe/za%C5%BC%C3%B3%C5%82%C4%87",
    );
    expect(render).not.toHaveBeenCalled();
  });

  it("keeps wildcard segment boundaries and encodes a query capture once", async () => {
    const { request } = setup([
      { source: "/archive/:rest*", destination: "/blog/:rest*", status: 302 },
      {
        source: "/view.php",
        query: { t: ":value" },
        destination: "/new/:value",
      },
    ]);
    const result = await request("/archive/a/b%20c/");
    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toBe("/blog/a/b%20c");
    expect((await request("/view.php?t=a%2Bb")).headers.get("location")).toBe(
      "/new/a%2Bb",
    );
  });

  it("keeps a large fixed table separate from patterns and resolves the final entry", async () => {
    const { request } = setup(
      Array.from({ length: 1000 }, (_, id) => ({
        source: `/legacy/${id}`,
        destination: `/new/${id}`,
      })),
    );
    expect((await request("/legacy/999/")).headers.get("location")).toBe(
      "/new/999",
    );
    expect((await request("/legacy/1000")).status).toBe(200);
  });

  it("only calls an async resolver for the matched source and respects null", async () => {
    const lookup = vi.fn(async () => await Promise.resolve(null));
    const { request } = setup([{ source: "/legacy/:id", destination: lookup }]);
    await request("/legacy/12", "POST");
    await request("/new/12");
    expect(lookup).not.toHaveBeenCalled();
    expect(await (await request("/legacy/12")).text()).toBe("rendered");
    expect(lookup).toHaveBeenCalledOnce();
  });

  it.each(["/api/internal", "/pl/admin/users", "/_server/fn", "/_build/main"])(
    "skips reserved path %s",
    async path => {
      const resolve = vi.fn(() => "/new");
      await setup([{ source: "/:rest*", destination: resolve }]).request(path);
      expect(resolve).not.toHaveBeenCalled();
    },
  );

  it.each([
    "/view?t=1&t=2",
    "/view?t=..",
    "/view?t=%2F%2Fhost",
    "/old/%5Cbad",
    "/old/%2fhost",
    "/old/%0d%0a",
    "/old/%zz",
  ])("ignores unsafe or ambiguous captures in %s", async path => {
    const { request } = setup([
      { source: "/view", query: { t: ":id" }, destination: "/new/:id" },
      { source: "/old/:slug", destination: "/new/:slug" },
    ]);
    expect((await request(path)).headers.has("location")).toBe(false);
  });

  it.each([
    "https://elsewhere.test",
    "//elsewhere.test",
    "/\\evil",
    "/%2e%2e//evil",
    "/a/..//evil",
    "/old/",
    "/next",
  ])("refuses unsafe destinations or loops through %s", async target => {
    const { request } = setup([
      { source: "/old", destination: () => target },
      { source: "/next", destination: () => "/old" },
    ]);
    expect((await request("/old")).status).toBe(200);
  });

  it.each([
    [
      { source: "/a", destination: "/b/" },
      { source: "/b", destination: "/a" },
    ],
    [
      { source: "/x/:id", destination: "/b" },
      { source: "/x/:slug", destination: "/c" },
    ],
    [
      { source: "/a", destination: "/b" },
      { source: "/b", destination: "/c" },
    ],
    [
      { source: "/a", destination: () => null },
      { source: "/a/", destination: "/c" },
    ],
    [{ source: "/x/:slug", destination: "/b/:missing" }],
    [{ source: "/x/:id/:id", destination: "/b" }],
    [{ source: "/x/:rest*/end", destination: "/b" }],
    [{ source: "/x", destination: "//example.org" }],
    [{ source: "/x", destination: "/a", permanent: true, status: 301 }],
  ] satisfies RedirectRule[][])(
    "rejects an invalid declaration at startup",
    (...rules) => {
      expect(() => setup(rules)).toThrow(/VitNode redirects/);
    },
  );
});

describe("migration output", () => {
  it("validates source formats before writing a file", () => {
    expect(() =>
      generateMigrationRedirects([
        { destination: topic, sources: [{ source: "/topic/:slug" }] },
      ]),
    ).toThrow(/unknown parameter id/);
  });

  it("resolves both formats as a guest and never guesses a missing ID", async () => {
    const source = generateMigrationRedirects([
      {
        destination: { ...topic, ids: { 7: 42 } },
        sources: [
          { source: "/topic/:id-:slug" },
          { source: "/index.php", query: { showtopic: ":id" } },
        ],
      },
    ]);
    const { stripTypeScriptTypes } = await import("node:module");
    const js = stripTypeScriptTypes(source);
    const generated: { migrationRedirects: RedirectRule[] } = await import(
      /* @vite-ignore */ `data:text/javascript,${encodeURIComponent(js)}`
    );
    const { request, render } = setup(generated.migrationRedirects);
    for (const path of [
      "/pl/topic/7-an-old-title/",
      "/pl/index.php?showtopic=7",
    ]) {
      const response = await request(path);
      expect(response.status).toBe(308);
      expect(response.headers.get("location")).toBe(
        "/pl/forum/topics/42-current",
      );
      expect(response.headers.get("cache-control")).toContain("no-store");
    }
    expect(render).toHaveBeenCalledTimes(2);
    for (const [req] of render.mock.calls) {
      const url = new URL(req.url);
      expect(url.pathname).toBe(
        "/api/@vitnode/forum/content/topics/delivery/item/42",
      );
      expect(url.searchParams.get("locale")).toBe("pl");
      expect(req.redirect).toBe("manual");
      expect(req.headers.has("cookie")).toBe(false);
      expect(req.headers.has("authorization")).toBe(false);
    }
    expect((await request("/topic/42-unknown")).status).toBe(200);
    expect(render).toHaveBeenCalledTimes(3);
  });

  it("uses a preserved ID and honors the resolved locale", async () => {
    const { request, render } = setup(
      [{ source: "/topic/:id", destination: { ...topic, id: ":id" } }],
      () =>
        Response.json({ canonicalInternalPath: "/new/hello", locale: "pl" }),
    );
    expect((await request("/topic/15")).headers.get("location")).toBe(
      "/pl/nowe/hello",
    );
    expect(new URL(render.mock.calls[0][0].url).pathname).toMatch(/item\/15$/);
  });

  it.each([
    [302, 503],
    [403, 200],
    [404, 200],
    [503, 503],
  ])("does not redirect a delivery %i", async (status, expected) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { request } = setup(
      [{ source: "/topic/:id", destination: { ...topic, id: ":id" } }],
      () => new Response(null, { status }),
    );
    const response = await request("/topic/15");
    expect(response.status).toBe(expected);
    expect(response.headers.has("location")).toBe(false);
  });
});
