import { describe, expect, it } from "vitest";

import { testContentLocaleRouting } from "@/tests/content-fixtures";

import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";
import type {
  ContentSlugHistoryModel,
  ContentSlugHistoryTarget,
} from "./slug-history-model";

import { defineContentType } from "../define";
import { ContentDeliverySlugReserved } from "../errors";
import { field } from "../fields";
import { applyContentDeliveryWrite } from "./delivery-writes";

const articleType = defineContentType({
  id: "writes.article",
  editorial: true,
  delivery: { redirects: true },
  fields: {
    slug: field.slug({ source: "title" }),
    title: field.text({ required: true }),
  },
  publication: true,
  publicApi: {
    fields: ["id", "title", "slug"],
    path: "articles",
  },
  tableName: "writes_articles",
});

const localizedType = defineContentType({
  id: "writes.localized",
  editorial: true,
  delivery: { redirects: true },
  fields: {
    slug: field.slug({ localized: true, source: "title" }),
    title: field.text({ localized: true, required: true }),
  },
  localization: { defaultLocale: "en" },
  publication: true,
  publicApi: {
    fields: ["id", "title", "slug"],
    path: "articles",
  },
  tableName: "writes_localized",
});

interface Call {
  args: ContentSlugHistoryTarget | Omit<ContentSlugHistoryTarget, "locale">;
  kind: "assertAvailable" | "ensureCurrent" | "reserve" | "retire";
}

const recorder = ({
  existing = null,
  reserved = null,
  retired = true,
}: {
  existing?: null | string[];
  reserved?: null | string;
  retired?: boolean;
} = {}) => {
  const calls: Call[] = [];
  const rows = new Set<string>(existing ?? []);

  const refuse = (args: ContentSlugHistoryTarget) => {
    if (reserved !== null && args.slug === reserved) {
      throw new ContentDeliverySlugReserved({
        contentTypeId: "writes.article",
        locale: args.locale,
        slug: args.slug,
      });
    }
  };

  const model: ContentSlugHistoryModel = {
    assertAvailable: async (_tx, args) => {
      calls.push({ args, kind: "assertAvailable" });
      refuse(args);

      return await Promise.resolve();
    },
    ensureCurrent: async (_tx, args) => {
      calls.push({ args, kind: "ensureCurrent" });
      refuse(args);
      const created = !rows.has(args.slug);
      rows.add(args.slug);

      return await Promise.resolve({ created });
    },
    list: async () => await Promise.resolve([]),
    owner: async () => await Promise.resolve(null),
    reserve: async (_tx, args) => {
      calls.push({ args, kind: "reserve" });
      refuse(args);
      const created = !rows.has(args.slug);
      rows.add(args.slug);

      return await Promise.resolve({ created });
    },
    retire: async (_tx, args) => {
      calls.push({ args, kind: "retire" });

      return await Promise.resolve({
        retired: existing === null ? retired : rows.has(args.slug),
      });
    },
  };

  return { calls, model };
};

const tx = {} as ContentDatabase;

const apply = async (
  definition: AnyContentTypeDefinition,
  transition: Parameters<typeof applyContentDeliveryWrite>[0]["transition"],
  options?: Parameters<typeof recorder>[0] & {
    routing?: ReturnType<typeof testContentLocaleRouting>;
  },
) => {
  const { calls, model } = recorder(options);
  const outcome = await applyContentDeliveryWrite({
    definition,
    routing: options?.routing ?? testContentLocaleRouting(),
    slugHistory: model,
    transition,
    tx,
  });

  return { calls, outcome };
};

describe("a draft", () => {
  it("checks its slug but reserves nothing", async () => {
    const { calls, outcome } = await apply(articleType, {
      isPublic: false,
      itemId: 1,
      languageId: null,
      locale: null,
      previousSlug: null,
      slug: "hello",
      wasPublic: false,
    });

    expect(calls.map(call => call.kind)).toStrictEqual(["assertAvailable"]);
    expect(outcome).toMatchObject({
      canonicalPath: "/articles/hello",
      redirectCreated: false,
      // Neither public before nor after, so no sitemap file lists it either way.
      sitemap: { contentChanged: false, indexChanged: false },
      slugChanged: false,
    });
  });

  it("creates no redirect when its slug is corrected before publication", async () => {
    const { calls, outcome } = await apply(
      articleType,
      {
        isPublic: false,
        itemId: 1,
        languageId: null,
        locale: null,
        previousSlug: "typo",
        slug: "fixed",
        wasPublic: false,
      },
      { retired: false },
    );

    expect(calls.map(call => call.kind)).toStrictEqual([
      "retire",
      "assertAvailable",
    ]);
    expect(outcome).toMatchObject({
      previousPath: "/articles/typo",
      redirectCreated: false,
      slugChanged: true,
    });
  });
});

describe("publishing", () => {
  it("reserves the current address", async () => {
    const { calls, outcome } = await apply(articleType, {
      isPublic: true,
      itemId: 1,
      languageId: null,
      locale: null,
      previousSlug: "hello",
      slug: "hello",
      wasPublic: false,
    });

    expect(calls).toStrictEqual([
      {
        args: {
          itemId: 1,
          languageId: null,
          locale: null,
          path: "/articles/hello",
          slug: "hello",
        },
        kind: "reserve",
      },
    ]);
    expect(outcome).toMatchObject({
      sitemap: { contentChanged: true, indexChanged: true },
      slugChanged: false,
    });
  });

  it("refuses an address another record's history owns", async () => {
    await expect(
      apply(
        articleType,
        {
          isPublic: true,
          itemId: 2,
          languageId: null,
          locale: null,
          previousSlug: "hello",
          slug: "hello",
          wasPublic: false,
        },
        { reserved: "hello" },
      ),
    ).rejects.toThrow(ContentDeliverySlugReserved);
  });
});

describe("moving a published URL", () => {
  it("retires the old address and reserves the new one, in that order", async () => {
    const { calls, outcome } = await apply(articleType, {
      isPublic: true,
      itemId: 1,
      languageId: null,
      locale: null,
      previousSlug: "old",
      slug: "new",
      wasPublic: true,
    });

    // The order matters: the old address has to be on file before it can be
    // retired, and retired before the new one is reserved, or a move from `a`
    // to `b` and back would hit its own live reservation.
    expect(calls.map(call => call.kind)).toStrictEqual([
      "ensureCurrent",
      "retire",
      "reserve",
    ]);
    expect(outcome).toMatchObject({
      canonicalPath: "/articles/new",
      previousPath: "/articles/old",
      previousSlug: "old",
      redirectCreated: true,
      sitemap: { contentChanged: true, indexChanged: false },
      slugChanged: true,
    });
  });

  it("reports no redirect when the old slug had never been live", async () => {
    const { outcome } = await apply(
      articleType,
      {
        isPublic: true,
        itemId: 1,
        languageId: null,
        locale: null,
        previousSlug: "old",
        slug: "new",
        wasPublic: true,
      },
      { retired: false },
    );

    expect(outcome).toMatchObject({
      redirectCreated: false,
      slugChanged: true,
    });
  });
});

describe("unpublishing and deleting", () => {
  it("keeps the address on file when a record stops being public", async () => {
    const { calls, outcome } = await apply(articleType, {
      isPublic: false,
      itemId: 1,
      languageId: null,
      locale: null,
      previousSlug: "hello",
      slug: "hello",
      wasPublic: true,
    });

    // Not retired and not reserved, but established: an unpublished URL must
    // not be inherited by an unrelated record.
    expect(calls.map(call => call.kind)).toStrictEqual(["ensureCurrent"]);
    expect(outcome).toMatchObject({
      sitemap: { contentChanged: true, indexChanged: true },
      slugChanged: false,
    });
  });

  it("keeps the address on file after a delete, and reports the lost line", async () => {
    const { calls, outcome } = await apply(articleType, {
      isPublic: false,
      itemId: 1,
      languageId: null,
      locale: null,
      previousSlug: "hello",
      slug: null,
      wasPublic: true,
    });

    // Left current rather than retired: there is nothing to redirect to, and
    // the address must not start resolving to unrelated content.
    expect(calls.map(call => call.kind)).toStrictEqual(["ensureCurrent"]);
    expect(outcome).toMatchObject({
      canonicalPath: null,
      sitemap: { contentChanged: true, indexChanged: true },
      slug: null,
      slugChanged: false,
    });
  });

  it("writes nothing when a draft is deleted", async () => {
    const { calls } = await apply(articleType, {
      isPublic: false,
      itemId: 1,
      languageId: null,
      locale: null,
      previousSlug: "never-live",
      slug: null,
      wasPublic: false,
    });

    expect(calls).toStrictEqual([]);
  });
});

describe("a localized slug", () => {
  it("carries the language on every write, so histories stay isolated", async () => {
    const { calls } = await apply(localizedType, {
      isPublic: true,
      itemId: 7,
      languageId: 2,
      locale: "pl",
      previousSlug: "stary",
      slug: "nowy",
      wasPublic: true,
    });

    expect(calls).toStrictEqual([
      {
        args: {
          itemId: 7,
          languageId: 2,
          locale: "pl",
          // Locale prefix included, so a Polish redirect never points at an
          // English URL.
          path: "/pl/articles/stary",
          slug: "stary",
        },
        kind: "ensureCurrent",
      },
      { args: { itemId: 7, languageId: 2, slug: "stary" }, kind: "retire" },
      {
        args: {
          itemId: 7,
          languageId: 2,
          locale: "pl",
          path: "/pl/articles/nowy",
          slug: "nowy",
        },
        kind: "reserve",
      },
    ]);
  });

  it("builds locale-prefixed paths on both sides of the move", async () => {
    const { outcome } = await apply(localizedType, {
      isPublic: true,
      itemId: 7,
      languageId: 2,
      locale: "pl",
      previousSlug: "stary",
      slug: "nowy",
      wasPublic: true,
    });

    expect(outcome).toMatchObject({
      canonicalPath: "/pl/articles/nowy",
      locale: "pl",
      previousPath: "/pl/articles/stary",
    });
  });
});

describe("the locale routing policy", () => {
  it("records the default language unprefixed and a translated route for the rest", async () => {
    const routing = testContentLocaleRouting({
      routePaths: { pl: { "/articles/:slug": "/artykuly/:slug" } },
    });

    const english = await apply(
      localizedType,
      {
        isPublic: true,
        itemId: 7,
        languageId: 1,
        locale: "en",
        previousSlug: "old",
        slug: "hello-world",
        wasPublic: true,
      },
      { routing },
    );
    const polish = await apply(
      localizedType,
      {
        isPublic: true,
        itemId: 7,
        languageId: 2,
        locale: "pl",
        previousSlug: "stary",
        slug: "witaj-swiecie",
        wasPublic: true,
      },
      { routing },
    );

    expect(english.outcome).toMatchObject({
      canonicalPath: "/articles/hello-world",
      previousPath: "/articles/old",
    });
    expect(polish.outcome).toMatchObject({
      canonicalPath: "/pl/artykuly/witaj-swiecie",
      previousPath: "/pl/artykuly/stary",
    });
  });
});

describe("a record that predates slug history", () => {
  it("redirects its first slug change instead of losing the URL", async () => {
    const { calls, outcome } = await apply(
      articleType,
      {
        isPublic: true,
        itemId: 1,
        languageId: null,
        locale: null,
        previousSlug: "hello",
        slug: "world",
        wasPublic: true,
      },
      { existing: [] },
    );

    // The bootstrap puts `hello` on file, so the retire has something to retire
    // and `/articles/hello` answers 308.
    expect(calls.map(call => call.kind)).toStrictEqual([
      "ensureCurrent",
      "retire",
      "reserve",
    ]);
    expect(calls[0].args).toMatchObject({
      path: "/articles/hello",
      slug: "hello",
    });
    expect(outcome).toMatchObject({
      previousPath: "/articles/hello",
      previousSlug: "hello",
      redirectCreated: true,
    });
  });

  it("reserves the address it is deleted from, so nobody inherits it", async () => {
    const { calls } = await apply(
      articleType,
      {
        isPublic: false,
        itemId: 1,
        languageId: null,
        locale: null,
        previousSlug: "hello",
        slug: null,
        wasPublic: true,
      },
      { existing: [] },
    );

    expect(calls.map(call => call.kind)).toStrictEqual(["ensureCurrent"]);
    expect(calls[0].args).toMatchObject({ slug: "hello" });
  });

  it("reserves the address it is unpublished from", async () => {
    const { calls } = await apply(
      articleType,
      {
        isPublic: false,
        itemId: 1,
        languageId: null,
        locale: null,
        previousSlug: "hello",
        slug: "hello",
        wasPublic: true,
      },
      { existing: [] },
    );

    expect(calls.map(call => call.kind)).toStrictEqual(["ensureCurrent"]);
  });

  it("invents no history for a draft whose slug is corrected", async () => {
    const { calls, outcome } = await apply(
      articleType,
      {
        isPublic: false,
        itemId: 1,
        languageId: null,
        locale: null,
        previousSlug: "draft-old",
        slug: "draft-new",
        wasPublic: false,
      },
      { existing: [] },
    );

    // A redirect from an address that was never public would reserve a URL for
    // nobody.
    expect(calls.map(call => call.kind)).toStrictEqual([
      "retire",
      "assertAvailable",
    ]);
    expect(outcome.redirectCreated).toBe(false);
  });

  it("bootstraps nothing when it stays published at the same address", async () => {
    const { calls } = await apply(
      articleType,
      {
        isPublic: true,
        itemId: 1,
        languageId: null,
        locale: null,
        previousSlug: "hello",
        slug: "hello",
        wasPublic: true,
      },
      { existing: [] },
    );

    // Nothing is leaving service, so `reserve` alone is enough.
    expect(calls.map(call => call.kind)).toStrictEqual(["reserve"]);
  });

  it("stays idempotent when the address is already on file", async () => {
    const { calls, outcome } = await apply(
      articleType,
      {
        isPublic: true,
        itemId: 1,
        languageId: null,
        locale: null,
        previousSlug: "hello",
        slug: "world",
        wasPublic: true,
      },
      { existing: ["hello"] },
    );

    // `ensureCurrent` left the row that was already there as it was.
    expect(calls.map(call => call.kind)).toStrictEqual([
      "ensureCurrent",
      "retire",
      "reserve",
    ]);
    expect(outcome.redirectCreated).toBe(true);
  });

  it("keeps a move away and back idempotent", async () => {
    // `a -> b`, on a record whose history predates Stage 8.
    const away = await apply(
      articleType,
      {
        isPublic: true,
        itemId: 1,
        languageId: null,
        locale: null,
        previousSlug: "a",
        slug: "b",
        wasPublic: true,
      },
      { existing: [] },
    );
    expect(away.outcome.redirectCreated).toBe(true);

    // `b -> a`, now that both addresses are on file. `b` retires and `a` comes back
    // into service through `reserve`, which is the one call allowed to un-retire.
    const back = await apply(
      articleType,
      {
        isPublic: true,
        itemId: 1,
        languageId: null,
        locale: null,
        previousSlug: "b",
        slug: "a",
        wasPublic: true,
      },
      { existing: ["a", "b"] },
    );

    expect(back.calls.map(call => call.kind)).toStrictEqual([
      "ensureCurrent",
      "retire",
      "reserve",
    ]);
    expect(back.outcome).toMatchObject({
      canonicalPath: "/articles/a",
      previousSlug: "b",
      redirectCreated: true,
    });
  });

  it("skips an address the engine cannot build a path for", async () => {
    const { calls } = await apply(
      articleType,
      {
        isPublic: true,
        itemId: 1,
        languageId: null,
        locale: null,
        previousSlug: "   ",
        slug: "world",
        wasPublic: true,
      },
      { existing: [] },
    );

    expect(calls.map(call => call.kind)).toStrictEqual(["retire", "reserve"]);
  });
});

describe("delivery without redirects", () => {
  it("reports the paths and writes no history at all", async () => {
    const withoutRedirects = defineContentType({
      id: "writes.no-redirects",
      delivery: { sitemap: true },
      fields: {
        slug: field.slug({ source: "title" }),
        title: field.text({ required: true }),
      },
      publication: true,
      publicApi: { fields: ["id", "title", "slug"], path: "a" },
      tableName: "writes_no_redirects",
    });

    const outcome = await applyContentDeliveryWrite({
      definition: withoutRedirects,
      routing: testContentLocaleRouting(),
      // `null` is how the caller says "this content type keeps no history".
      slugHistory: null,
      transition: {
        isPublic: true,
        itemId: 1,
        languageId: null,
        locale: null,
        previousSlug: "old",
        slug: "new",
        wasPublic: true,
      },
      tx,
    });

    expect(outcome).toMatchObject({
      canonicalPath: "/a/new",
      previousPath: "/a/old",
      redirectCreated: false,
      sitemap: { contentChanged: true, indexChanged: false },
      slugChanged: true,
    });
  });
});
