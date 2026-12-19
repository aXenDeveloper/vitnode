import { SaxesParser } from "saxes";
import { describe, expect, it } from "vitest";

import type { ContentFeedDocument } from "./feed";

import {
  CONTENT_FEED_EMPTY_UPDATED,
  contentFeedAtomXml,
  contentFeedEntryId,
  contentFeedId,
  contentFeedPath,
  contentFeedRssXml,
  contentFeedSummary,
  contentFeedTitle,
  parseContentFeedPath,
} from "./feed";

interface XmlNode {
  attributes: Record<string, string>;
  children: XmlNode[];
  name: string;
  namespace: string;
  text: string;
}

/**
 * Parses with saxes, a strict, independent XML 1.0 parser: a document that is
 * not well-formed, or holds a character XML forbids, throws.
 */
const parse = (xml: string): XmlNode => {
  const parser = new SaxesParser({ xmlns: true });
  const stack: XmlNode[] = [];
  let root: null | XmlNode = null;
  parser.on("error", error => {
    throw error;
  });
  parser.on("opentag", tag => {
    const node: XmlNode = {
      attributes: Object.fromEntries(
        Object.values(tag.attributes).map(attribute => [
          attribute.name,
          attribute.value,
        ]),
      ),
      children: [],
      name: tag.local,
      namespace: tag.uri,
      text: "",
    };
    stack.at(-1)?.children.push(node);
    root ??= node;
    stack.push(node);
  });
  parser.on("text", text => {
    const current = stack.at(-1);
    if (current) current.text += text;
  });
  parser.on("closetag", () => {
    stack.pop();
  });
  parser.write(xml).close();
  if (!root) throw new Error("No root element");

  return root;
};

const child = (node: XmlNode, name: string): XmlNode => {
  const found = node.children.find(item => item.name === name);
  if (!found) throw new Error(`No <${name}> in <${node.name}>`);

  return found;
};

const all = (node: XmlNode, name: string): XmlNode[] =>
  node.children.filter(item => item.name === name);

const TRICKY_TITLE = 'Zażółć gęślą jaźń ☕ "R&D" <script> & Tom\'s café 🇵🇱';
const CONTROL_SUMMARY = "Bell\u0007 form\u000C feed\u0000 null \uD800 lone";

const document = (
  entries: ContentFeedDocument["entries"] = [],
): ContentFeedDocument => ({
  alternateUrl: "https://example.com/blog?tag=a&b=c",
  author: "Brew & Co",
  description: "News <and> notes",
  entries,
  id: "urn:uuid:00000000-0000-5000-8000-000000000000",
  language: "pl",
  selfUrl: "https://example.com/pl/feeds/blog.rss",
  title: TRICKY_TITLE,
});

const entry = (
  overrides: Partial<ContentFeedDocument["entries"][number]> = {},
) => ({
  id: "urn:uuid:11111111-1111-5111-8111-111111111111",
  // 10:00 at +02:00 is 08:00 UTC.
  published: new Date("2026-03-01T10:00:00+02:00"),
  summary: CONTROL_SUMMARY,
  title: TRICKY_TITLE,
  updated: new Date("2026-03-02T09:30:00-05:00"),
  url: "https://example.com/blog/article/zazolc?x=1&y=2",
  ...overrides,
});

it("uses a parser that rejects what a reader would reject", () => {
  expect(() => parse("<a>Tom & Jerry</a>")).toThrow();
  expect(() => parse("<a>\u0007</a>")).toThrow();
});

describe("contentFeedRssXml", () => {
  it("is well-formed RSS 2.0 with every text escaped exactly once", () => {
    const xml = contentFeedRssXml(document([entry()]));
    const rss = parse(xml);
    const channel = child(rss, "channel");
    const item = child(channel, "item");

    expect(rss.attributes.version).toBe("2.0");
    expect(child(channel, "title").text).toBe(TRICKY_TITLE);
    expect(child(channel, "link").text).toBe(
      "https://example.com/blog?tag=a&b=c",
    );
    expect(child(channel, "description").text).toBe("News <and> notes");
    expect(child(channel, "language").text).toBe("pl");
    expect(child(item, "title").text).toBe(TRICKY_TITLE);
    expect(child(item, "link").text).toBe(
      "https://example.com/blog/article/zazolc?x=1&y=2",
    );
    // Not double-escaped: the source never contains `&amp;amp;`.
    expect(xml).not.toContain("&amp;amp;");
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  });

  it("drops characters XML forbids instead of breaking the document", () => {
    const item = child(
      child(parse(contentFeedRssXml(document([entry()]))), "channel"),
      "item",
    );

    expect(child(item, "description").text).toBe("Bell form feed null  lone");
  });

  it("marks the guid as not a permalink and writes RFC 822 dates in GMT", () => {
    const channel = child(
      parse(contentFeedRssXml(document([entry()]))),
      "channel",
    );
    const item = child(channel, "item");

    expect(child(item, "guid").attributes.isPermaLink).toBe("false");
    expect(child(item, "pubDate").text).toBe("Sun, 01 Mar 2026 08:00:00 GMT");
    expect(child(channel, "lastBuildDate").text).toBe(
      "Mon, 02 Mar 2026 14:30:00 GMT",
    );
    const self = all(channel, "link").find(
      link => link.namespace === "http://www.w3.org/2005/Atom",
    );
    expect(self?.attributes).toMatchObject({
      href: "https://example.com/pl/feeds/blog.rss",
      rel: "self",
      type: "application/rss+xml",
    });
  });

  it("is a valid channel with no items and no build date when empty", () => {
    const channel = child(parse(contentFeedRssXml(document())), "channel");

    expect(all(channel, "item")).toHaveLength(0);
    expect(all(channel, "lastBuildDate")).toHaveLength(0);
  });
});

describe("contentFeedAtomXml", () => {
  it("is well-formed Atom with the required feed and entry elements", () => {
    const feed = parse(contentFeedAtomXml(document([entry()])));
    const item = child(feed, "entry");

    expect(feed.namespace).toBe("http://www.w3.org/2005/Atom");
    expect(feed.attributes["xml:lang"]).toBe("pl");
    expect(child(feed, "title").text).toBe(TRICKY_TITLE);
    expect(child(child(feed, "author"), "name").text).toBe("Brew & Co");
    expect(
      all(feed, "link").map(link => [
        link.attributes.rel,
        link.attributes.href,
      ]),
    ).toEqual([
      ["self", "https://example.com/pl/feeds/blog.rss"],
      ["alternate", "https://example.com/blog?tag=a&b=c"],
    ]);
    expect(child(item, "id").text).toMatch(/^urn:uuid:/);
    expect(child(item, "published").text).toBe("2026-03-01T08:00:00Z");
    expect(child(item, "updated").text).toBe("2026-03-02T14:30:00Z");
    expect(child(feed, "updated").text).toBe("2026-03-02T14:30:00Z");
    expect(child(item, "summary").attributes.type).toBe("text");
  });

  it("gives an empty feed a fixed `updated`, so its bytes never change", () => {
    const xml = contentFeedAtomXml(document());

    expect(child(parse(xml), "updated").text).toBe(
      `${CONTENT_FEED_EMPTY_UPDATED.toISOString().slice(0, 19)}Z`,
    );
    expect(contentFeedAtomXml(document())).toBe(xml);
  });

  it("serializes the same input to the same bytes, in the order given", () => {
    const entries = [
      entry({ id: "urn:uuid:b", title: "B" }),
      entry({ id: "urn:uuid:a", title: "A" }),
    ];
    const xml = contentFeedAtomXml(document(entries));

    expect(contentFeedAtomXml(document(entries))).toBe(xml);
    expect(
      all(parse(xml), "entry").map(item => child(item, "title").text),
    ).toEqual(["B", "A"]);
  });
});

describe("feed identifiers", () => {
  const base = {
    contentTypeId: "blog.post",
    itemId: "42",
    locale: "en",
    namespace: "example.com",
  };

  it("derives the same urn:uuid every time from identity alone", async () => {
    const id = await contentFeedEntryId(base);

    expect(id).toMatch(
      /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(await contentFeedEntryId(base)).toBe(id);
  });

  it.each([
    ["another record", { itemId: "43" }],
    ["another language", { locale: "pl" }],
    ["another content type", { contentTypeId: "forum.topic" }],
    ["another site namespace", { namespace: "example.org" }],
  ])("differs for %s", async (_, change) => {
    expect(await contentFeedEntryId({ ...base, ...change })).not.toBe(
      await contentFeedEntryId(base),
    );
  });

  it("keeps feed ids apart from item ids and per scope", async () => {
    const whole = await contentFeedId({
      key: "blog",
      locale: "en",
      namespace: "example.com",
      scope: null,
    });

    expect(
      await contentFeedId({
        key: "blog",
        locale: "en",
        namespace: "example.com",
        scope: "3",
      }),
    ).not.toBe(whole);
    expect(whole).not.toBe(await contentFeedEntryId(base));
  });
});

describe("contentFeedSummary", () => {
  it("flattens rich text and cuts at a word with an ellipsis", () => {
    const doc = {
      content: [
        {
          content: [
            { text: "Pierwszy akapit z polskimi znakami: żółć.", type: "text" },
          ],
          type: "paragraph",
        },
        {
          content: [
            { text: "Second paragraph that goes on and on.", type: "text" },
          ],
          type: "paragraph",
        },
      ],
      type: "doc",
    };

    expect(contentFeedSummary(doc, 50)).toBe(
      "Pierwszy akapit z polskimi znakami: żółć. Second…",
    );
  });

  it("counts an emoji as one character and never splits it", () => {
    const summary = contentFeedSummary("☕".repeat(30), 10);

    expect([...(summary ?? "")]).toHaveLength(10);
    expect(summary?.endsWith("☕…")).toBe(true);
  });

  it.each([[""], ["   "], [null], [42]])("is null for %j", value => {
    expect(contentFeedSummary(value)).toBeNull();
  });

  it("collapses a title to one clean line", () => {
    expect(contentFeedTitle(" Hello\n\u0007 world ")).toBe("Hello world");
    expect(contentFeedTitle("\u0000")).toBeNull();
  });
});

describe("feed paths", () => {
  it.each([
    [{ format: "rss", key: "blog", scope: null }, "/feeds/blog.rss"],
    [{ format: "atom", key: "forum", scope: 12 }, "/feeds/forum/12.atom"],
  ] as const)("builds %j", (address, path) => {
    expect(contentFeedPath(address)).toBe(path);
    expect(parseContentFeedPath(path)).toEqual({
      ...address,
      scope: address.scope === null ? null : String(address.scope),
    });
  });

  it.each([
    "/feeds/blog.xml",
    "/feeds/Blog.rss",
    "/feeds/blog/012.rss",
    "/feeds/blog/0.rss",
    "/feeds/blog/1/2.rss",
    "/feeds/blog/../x.rss",
    "/feeds/blog/-1.rss",
    "/feeds/.rss",
    "/feeds/blog.rss/",
  ])("refuses %s rather than guess", path => {
    expect(parseContentFeedPath(path)).toBeNull();
  });
});
