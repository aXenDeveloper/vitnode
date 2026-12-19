import type { ContentFeedPage } from "@vitnode/api/content/feed";
import type { LocaleConfig } from "@vitnode/api/lib/i18n/types";

import { describe, expect, it, vi } from "vitest";

import type { VitNodeConfig } from "@/vitnode.config";

import type { SeoContentFeedFetch, SeoContentFeedResult } from "./feeds.server";
import type { SeoContentFeedSource } from "./manifest";
import type { VitNodeSeoConfig } from "./types";

import { createSeoSitemapCache } from "./cache.server";
import { readContentFeedPage } from "./feeds.server";
import { createSeoHandler } from "./server";

const WEB = "https://example.com";

const I18N: VitNodeConfig["i18n"] = {
  defaultLocale: "en",
  locales: [
    { code: "en", name: "English" },
    { code: "pl", name: "Polski" },
  ] satisfies LocaleConfig[],
};

const SOURCES: SeoContentFeedSource[] = [
  {
    contentTypeId: "blog.post",
    key: "blog",
    localized: true,
    module: "content/blog",
    path: "/delivery/feed",
    pluginId: "@vitnode/blog",
    scoped: true,
  },
  {
    contentTypeId: "forum.topic",
    key: "forum",
    localized: false,
    module: "content/topics",
    path: "/delivery/feed",
    pluginId: "@vitnode/forum",
    scoped: false,
  },
];

const item = (id: string, title: string) => ({
  itemId: id,
  locale: "en",
  publishedAt: "2026-03-01T08:00:00.000Z",
  summary: `About ${title}`,
  title,
  updatedAt: "2026-03-01T08:00:00.000Z",
  url: { path: `/blog/article/${id}` },
});

const page = (items = [item("1", "Hello")]): ContentFeedPage => ({
  contentTypeId: "blog.post",
  items,
  link: { path: "/blog" },
  locale: "en",
  scope: null,
  site: { description: "Coffee notes", name: "Brew Notes" },
  title: "Blog",
});

const setup = ({
  answer = async () => await Promise.resolve({ page: page(), status: 200 }),
  seo,
}: {
  answer?: SeoContentFeedFetch;
  seo?: VitNodeSeoConfig;
} = {}) => {
  const fetchFeed = vi.fn<SeoContentFeedFetch>(answer);
  const render = vi.fn(async () => await Promise.resolve(new Response("page")));
  const handler = createSeoHandler(
    render,
    {
      config: {
        config: { i18n: I18N, metadata: { title: "Test" }, plugins: [] },
        ...(seo === undefined ? {} : { seo }),
      },
      sitemap: { feeds: SOURCES, revision: "test", sources: [] },
    },
    {
      cache: createSeoSitemapCache("memory"),
      fetchFeed,
      fetchPage: async () => await Promise.reject(new Error("unused")),
      webOrigin: WEB,
    },
  );
  const request = async (path: string, init: RequestInit = {}) => {
    const response = await handler(new Request(new URL(path, WEB), init));

    return { body: await response.text(), response };
  };

  return { fetchFeed, render, request };
};

describe("withSeo feeds", () => {
  it("serves RSS and Atom with their media types and a strong ETag", async () => {
    const { request } = setup();

    const rss = await request("/feeds/blog.rss");
    const atom = await request("/feeds/blog.atom");

    expect(rss.response.status).toBe(200);
    expect(rss.response.headers.get("content-type")).toBe(
      "application/rss+xml; charset=utf-8",
    );
    expect(atom.response.headers.get("content-type")).toBe(
      "application/atom+xml; charset=utf-8",
    );
    expect(rss.response.headers.get("cache-control")).toBe("public, no-cache");
    expect(rss.response.headers.get("etag")).toMatch(/^"[\w-]+"$/);
    expect(rss.response.headers.get("last-modified")).toBeNull();
    expect(rss.body).toContain(
      '<atom:link href="https://example.com/feeds/blog.rss" rel="self"',
    );
    expect(atom.body).toContain('<title type="text">Blog - Brew Notes</title>');
  });

  it("reads the feed as the locale the URL names", async () => {
    const { fetchFeed, request } = setup();

    await request("/pl/feeds/blog.rss");
    await request("/feeds/forum.rss");

    expect(
      fetchFeed.mock.calls.map(([call]) => [call.locale, call.scope]),
    ).toEqual([
      ["pl", null],
      // A nonlocalized feed is read without a language.
      [null, null],
    ]);
  });

  it("answers 304 to the current validator only after rebuilding the feed", async () => {
    let items = [item("2", "Second"), item("1", "First")];
    const { fetchFeed, request } = setup({
      answer: async () =>
        await Promise.resolve({ page: page(items), status: 200 }),
    });

    const first = await request("/feeds/blog.atom");
    const etag = first.response.headers.get("etag") ?? "";

    const same = await request("/feeds/blog.atom", {
      headers: { "if-none-match": etag },
    });
    expect(same.response.status).toBe(304);
    expect(same.body).toBe("");
    expect(fetchFeed).toHaveBeenCalledTimes(2);

    // An edit changes the representation, so the old validator gets it.
    items = [item("2", "Second, edited"), item("1", "First")];
    const edited = await request("/feeds/blog.atom", {
      headers: { "if-none-match": etag },
    });
    expect(edited.response.status).toBe(200);
    expect(edited.body).toContain("Second, edited");

    // Access revoked: the API no longer returns item 2. The validator of the
    // edited feed is not honoured, and the private item is gone.
    const editedTag = edited.response.headers.get("etag") ?? "";
    items = [item("1", "First")];
    const revoked = await request("/feeds/blog.atom", {
      headers: { "if-none-match": editedTag },
    });
    expect(revoked.response.status).toBe(200);
    expect(revoked.body).not.toContain("Second");
  });

  it("answers HEAD with the headers and no body", async () => {
    const { request } = setup();

    const { body, response } = await request("/feeds/blog.rss", {
      method: "HEAD",
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("etag")).not.toBeNull();
    expect(Number(response.headers.get("content-length"))).toBeGreaterThan(0);
    expect(body).toBe("");
  });

  it.each([
    ["an unknown key", "/feeds/news.rss", 404],
    ["a scope on a feed that has none", "/feeds/forum/3.rss", 404],
    ["a scope with a leading zero", "/feeds/blog/03.rss", 404],
    ["a query string", "/feeds/blog.rss?scope=3", 400],
    ["a locale in the query", "/feeds/blog.rss?locale=pl", 400],
  ])("refuses %s without asking the API", async (_, path, status) => {
    const { fetchFeed, request } = setup();

    const { response } = await request(path);

    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(fetchFeed).not.toHaveBeenCalled();
  });

  it.each([
    ["a missing or private scope", { status: 404 }, 404],
    ["an offline site", { retryAfter: "120", status: 503 }, 503],
  ])("passes on %s, with nothing cached", async (_, result, status) => {
    const { request } = setup({
      answer: async () => await Promise.resolve(result),
    });

    const { body, response } = await request("/feeds/blog/7.rss");

    expect(response.status).toBe(status);
    expect(body).not.toContain("<rss");
    expect(response.headers.get("cache-control")).toBe("no-store");
    if (status === 503) expect(response.headers.get("retry-after")).toBe("120");
  });

  it("answers 503 rather than an empty feed when the API fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { request } = setup({
      answer: async () => await Promise.reject(new Error("down")),
    });

    const { response } = await request("/feeds/blog.rss");

    expect(response.status).toBe(503);
  });

  it("drops an item whose origin is not one this site serves", async () => {
    const { request } = setup({
      answer: async () =>
        await Promise.resolve({
          page: page([
            item("1", "Kept"),
            {
              ...item("2", "Elsewhere"),
              url: { origin: "https://evil.test", path: "/x" },
            },
          ]),
          status: 200,
        }),
    });

    const { body } = await request("/feeds/blog.rss");

    expect(body).toContain("Kept");
    expect(body).not.toContain("evil.test");
  });

  it("redirects a second spelling of the default locale to the canonical one", async () => {
    const { fetchFeed, request } = setup();

    const { response } = await request("/en/feeds/blog.rss");

    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(`${WEB}/feeds/blog.rss`);
    expect(fetchFeed).not.toHaveBeenCalled();
  });

  it("refuses methods other than GET and HEAD", async () => {
    const { request } = setup();

    const { response } = await request("/feeds/blog.rss", { method: "POST" });

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, HEAD");
  });

  it("leaves /feeds to the app when feeds are off", async () => {
    const { fetchFeed, render, request } = setup({
      seo: { feeds: { enabled: false } },
    });

    await request("/feeds/blog.rss");

    expect(fetchFeed).not.toHaveBeenCalled();
    expect(render).toHaveBeenCalledOnce();
  });

  it("keeps ids stable across hosts when the namespace is configured", async () => {
    const { request } = setup({
      seo: { feeds: { idNamespace: "brew.example" } },
    });
    const { request: other } = setup();

    const a = /<entry>\s*<id>([^<]+)/.exec(
      (await request("/feeds/blog.atom")).body,
    )?.[1];
    const b = /<entry>\s*<id>([^<]+)/.exec(
      (await other("/feeds/blog.atom")).body,
    )?.[1];

    expect(a).toMatch(/^urn:uuid:/);
    expect(a).not.toBe(b);
  });
});

describe("readContentFeedPage", () => {
  it("accepts the route's own shape", () => {
    expect(readContentFeedPage(page(), "test")).toEqual(page());
  });

  it.each([
    ["no items", { ...page(), items: undefined }],
    [
      "an item without a url",
      { ...page(), items: [{ ...item("1", "x"), url: 3 }] },
    ],
    ["a scope without a title", { ...page(), scope: { id: "1" } }],
  ])("refuses %s", (_, body) => {
    expect(() => readContentFeedPage(body, "test")).toThrow(/feed/);
  });
});
