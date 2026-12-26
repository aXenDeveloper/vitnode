import type { AnalyticsViewer } from "@vitnode/api/analytics";
import type { Context } from "hono";

import { validateAnalyticsRegistry } from "@vitnode/api/lib/analytics/sources";
import { PgDialect } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pg-proxy";
import { describe, expect, it } from "vitest";

import { forumApiPlugin } from "@/config.api";

import { forumAnalyticsSources } from "./sources";

const plugin = forumApiPlugin();
const STAFF_ROLE = 7;
const PRIVATE_FORUM = 12;

const forum = (
  id: number,
  name: string,
  parentId: null | number,
  translations = {},
) => ({
  definitionId: "forum.forums",
  id,
  metadata: {},
  name,
  parentId,
  policies: {},
  position: id,
  slug: name.toLowerCase(),
  translations,
});

/** What each table answers; a read of any other table is empty. */
const TABLES: Record<string, Record<string, unknown>[]> = {
  core_content_access_rules: [
    {
      action: "view",
      id: 1,
      mode: "roles",
      roleId: STAFF_ROLE,
      scopeId: String(PRIVATE_FORUM),
    },
  ],
  core_content_containers: [
    forum(11, "Help", null, { pl: { name: "Pomoc", slug: "pomoc" } }),
    forum(PRIVATE_FORUM, "Staff", null),
    // Inherits its parent's rule.
    forum(13, "Reports", PRIVATE_FORUM),
  ],
  forum_topics: [{ id: 5, slug: "grind-size", title: "Grind size" }],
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
      contentContainers: plugin.contentContainers?.map(definition => ({
        definition,
        pluginId: plugin.pluginId,
      })),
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

const [topics, replies] = forumAnalyticsSources;

describe("forum analytics sources", () => {
  it("are registered for the plugin's own content types", () => {
    expect(plugin.analytics?.sources).toBe(forumAnalyticsSources);
    const types = new Set(
      plugin.contentModels?.map(model => model.definition.id),
    );

    expect(() =>
      validateAnalyticsRegistry(
        forumAnalyticsSources.map(definition => ({
          definition,
          pluginId: plugin.pluginId,
        })),
        types,
      ),
    ).not.toThrow();
  });

  it.each([topics, replies])(
    "leave a private forum and its subforum out of $id for a member",
    async source => {
      const read = await source.read(context().c, member(2));
      if (!read) throw new Error("The source is available.");
      const { params } = new PgDialect().sqlToQuery(read.items);

      expect(read.restricted).toBe(true);
      expect(read.sections).toEqual([
        { href: "/forum/help", id: "11", label: "Help" },
      ]);
      expect(params).toContain(11);
      expect(params).not.toContain(PRIVATE_FORUM);
      expect(params).not.toContain(13);
    },
  );

  it.each([
    ["a member with the forum's role", member(STAFF_ROLE)],
    ["a root admin without it", ROOT],
  ])("show %s every forum, unrestricted", async (_, viewer) => {
    const read = await topics.read(context().c, viewer);

    expect(read?.restricted).toBe(false);
    expect(read?.sections.map(({ id }) => id)).toEqual(["11", "12", "13"]);
  });

  it("count a reply under a removed one, but not as a solution", async () => {
    const read = await topics.read(context().c, ROOT);
    if (!read?.questions) throw new Error("Topics can be answered.");
    const [firstReply, solved] = new PgDialect()
      .sqlToQuery(read.questions)
      .sql.split('as "firstReplyAt"');

    // Only a query that joins the comments above a reply can rule it out.
    expect(firstReply).not.toContain("left join");
    expect(solved).toContain("left join");
  });

  it("name forums in the request's language, else the default one", async () => {
    const read = await topics.read(context("pl").c, ROOT);

    expect(read?.sections.slice(0, 2)).toEqual([
      { href: "/forum/pomoc", id: "11", label: "Pomoc" },
      { href: "/forum/staff", id: "12", label: "Staff" },
    ]);
  });

  it("describe a batch in one query, within what the viewer may read", async () => {
    const { c, statements } = context();
    const labels = await topics.describe(c, {
      ids: ["5", "6", "not-an-id"],
      viewer: member(2),
    });
    const queries = statements.filter(({ text }) =>
      text.includes(' from "forum_topics"'),
    );

    expect([...labels]).toEqual([
      ["5", { href: "/forum/topics/grind-size", title: "Grind size" }],
    ]);
    expect(queries).toHaveLength(1);
    expect(queries[0].params).toEqual(expect.arrayContaining([5, 6, 11]));
    expect(queries[0].params).not.toContain(PRIVATE_FORUM);
  });
});
