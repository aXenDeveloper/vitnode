import { createLocaleRouting } from "@vitnode/api/lib/i18n/locale-routing";
import { describe, expect, it } from "vitest";

import { feedAlternateLinks } from "../metadata/alternates";
import { normalizePluginRouteHead } from "../plugin-routes/head";
import { contentFeedLinks } from "./links";

const routing = createLocaleRouting({
  defaultLocale: "en",
  domains: [
    { defaultLocale: "en", origin: "https://brew.example" },
    { defaultLocale: "pl", origin: "https://brew.example.pl" },
  ],
  locales: ["en", "pl"],
});

describe("contentFeedLinks", () => {
  it("offers both formats of one scope", () => {
    expect(
      contentFeedLinks({ feedKey: "forum", name: "Forum: Espresso", scope: 5 }),
    ).toEqual([
      {
        format: "rss",
        path: "/feeds/forum/5.rss",
        title: "Forum: Espresso (RSS)",
      },
      {
        format: "atom",
        path: "/feeds/forum/5.atom",
        title: "Forum: Espresso (Atom)",
      },
    ]);
  });

  it("offers nothing for a scope a guest cannot read", () => {
    expect(
      contentFeedLinks({
        available: false,
        feedKey: "blog",
        name: "Blog",
        scope: 4,
      }),
    ).toEqual([]);
  });
});

describe("feed head links", () => {
  it("are typed, titled and absolute in the page's locale and domain", () => {
    const feeds = contentFeedLinks({ feedKey: "blog", name: "Blog" });

    expect(
      feedAlternateLinks({ feeds, locale: "pl", localeRouting: routing }),
    ).toEqual([
      {
        href: "https://brew.example.pl/feeds/blog.rss",
        rel: "alternate",
        title: "Blog (RSS)",
        type: "application/rss+xml",
      },
      {
        href: "https://brew.example.pl/feeds/blog.atom",
        rel: "alternate",
        title: "Blog (Atom)",
        type: "application/atom+xml",
      },
    ]);
  });

  it("keep only well-formed feeds a plugin declares", () => {
    expect(
      normalizePluginRouteHead({
        feeds: [
          { format: "rss", path: "/feeds/blog.rss", title: "Blog (RSS)" },
          { format: "json", path: "/feeds/blog.json", title: "JSON" },
          { format: "atom", path: "https://evil.test/x.atom", title: "X" },
          { format: "atom", path: "/feeds/blog.atom", title: "" },
        ],
      }).feeds,
    ).toEqual([
      { format: "rss", path: "/feeds/blog.rss", title: "Blog (RSS)" },
    ]);
  });
});
