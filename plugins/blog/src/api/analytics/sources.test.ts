import type { AnalyticsViewer } from "@vitnode/api/analytics";
import type { Context } from "hono";

import { validateAnalyticsRegistry } from "@vitnode/api/lib/analytics/sources";
import { PgDialect } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pg-proxy";
import { describe, expect, it } from "vitest";

import { blogApiPlugin } from "@/config.api";

import { blogAnalyticsSources } from "./sources";

const plugin = blogApiPlugin();
const STAFF_ROLE = 7;
const PRIVATE_CATEGORY = 12;
const EN = 1;
const PL = 2;

const translation = (
  itemId: number,
  languageId: number,
  name: string,
  title = name,
) => ({
  friendlyUrl: title.toLowerCase().replaceAll(" ", "-"),
  // The joined read of `describe` selects the article's own id.
  id: itemId,
  itemId,
  languageId,
  name,
  title,
});

/** What each table answers; a read of any other table is empty. */
const TABLES: Record<string, Record<string, unknown>[]> = {
  blog_categories: [{ id: 11 }, { id: PRIVATE_CATEGORY }],
  blog_categories_translations: [
    translation(11, EN, "Guides"),
    translation(11, PL, "Poradniki"),
    translation(PRIVATE_CATEGORY, EN, "Staff notes"),
  ],
  blog_posts: [
    translation(5, EN, "Grind size"),
    translation(5, PL, "Mielenie"),
    translation(6, EN, "Water"),
    translation(7, PL, "Kawiarnie"),
  ],
  core_content_access_rules: [
    {
      action: "read",
      id: 1,
      mode: "roles",
      roleId: STAFF_ROLE,
      scopeId: String(PRIVATE_CATEGORY),
    },
  ],
  core_languages: [
    { code: "en", default: true, id: EN },
    { code: "pl", default: false, id: PL },
  ],
};

const context = (locale = "en") => {
  const statements: { params: unknown[]; text: string }[] = [];
  const db = drizzle(async (text, params) => {
    statements.push({ params, text });
    const [selection, from] = text.split(" from ");
    const rows = TABLES[/^"([^"]+)"/.exec(from)?.[1] ?? ""] ?? [];
    const columns = [
      ...selection.matchAll(/(?:"([^"]+)"\.)?"([^"]+)"(?=,|$)/g),
    ];
    // Scopes are read together with their rules.
    const rules = from.includes(' left join "core_content_access_rules"')
      ? TABLES.core_content_access_rules
      : [];

    return await Promise.resolve({
      rows: rows.map(row => {
        const rule = rules.find(({ scopeId }) => scopeId === String(row.id));

        return columns.map(([, source, column]) => {
          const read = source?.startsWith("core_content_access_rule")
            ? rule
            : row;

          return read?.[column] ?? null;
        });
      }),
    });
  });
  const values: Record<string, unknown> = {
    core: {
      contentContainers: [],
      contentModels: plugin.contentModels?.map(model => ({
        model,
        pluginId: plugin.pluginId,
      })),
    },
    db,
    i18n: { resolveLocale: () => locale },
  };

  return {
    c: {
      get: (key: string) => values[key],
      req: { method: "GET", query: () => undefined },
    } as unknown as Context,
    statements,
  };
};

const member = (roleId: number): AnalyticsViewer => ({
  actor: { kind: "member", roleIds: [roleId], system: false, userId: 1 },
  all: false,
});
const ROOT: AnalyticsViewer = { ...member(4), all: true };

const [articles, comments] = blogAnalyticsSources;

describe("blog analytics sources", () => {
  it("are registered for the plugin's own content types", () => {
    expect(plugin.analytics?.sources).toBe(blogAnalyticsSources);
    const types = new Set(
      plugin.contentModels?.map(model => model.definition.id),
    );

    expect(() =>
      validateAnalyticsRegistry(
        blogAnalyticsSources.map(definition => ({
          definition,
          pluginId: plugin.pluginId,
        })),
        types,
      ),
    ).not.toThrow();
  });

  it.each([articles, comments])(
    "leave a private category out of $id for a member",
    async source => {
      const read = await source.read(context().c, member(2));
      if (!read) throw new Error("The source is available.");
      const { params } = new PgDialect().sqlToQuery(read.items);

      expect(read.restricted).toBe(true);
      expect(read.sections).toEqual([
        { href: "/blog/category/guides", id: "11", label: "Guides" },
      ]);
      // Once to keep the articles, once to name only their readable categories.
      expect(params.filter(param => param === 11)).toHaveLength(2);
      expect(params).not.toContain(PRIVATE_CATEGORY);
    },
  );

  it.each([
    ["a member with the category's role", member(STAFF_ROLE)],
    ["a root admin without it", ROOT],
  ])("show %s every category, unrestricted", async (_, viewer) => {
    const read = await articles.read(context().c, viewer);

    expect(read?.restricted).toBe(false);
    expect(read?.sections.map(({ id }) => id)).toEqual(["11", "12"]);
  });

  it("name categories in the request's language, else the default one", async () => {
    const read = await articles.read(context("pl").c, ROOT);

    expect(read?.sections.map(({ label }) => label)).toEqual([
      "Poradniki",
      "Staff notes",
    ]);
  });

  it.each([
    [
      "en",
      { href: "/blog/article/grind-size", title: "Grind size" },
      // Only in Polish: no page in English, so no link.
      { href: null, title: "Kawiarnie" },
    ],
    [
      "pl",
      { href: "/blog/article/mielenie", title: "Mielenie" },
      { href: "/blog/article/kawiarnie", title: "Kawiarnie" },
    ],
  ])(
    "describe a batch in one query as the %s site shows it",
    async (locale, translated, polishOnly) => {
      const { c, statements } = context(locale);
      const labels = await articles.describe(c, {
        ids: ["5", "6", "7", "not-an-id"],
        viewer: ROOT,
      });

      expect(Object.fromEntries(labels)).toEqual({
        5: translated,
        6: { href: "/blog/article/water", title: "Water" },
        7: polishOnly,
      });
      expect(
        statements.filter(({ text }) => text.includes(' from "blog_posts"')),
      ).toHaveLength(1);
    },
  );
});
