import type { Context } from "hono";

import { core_roles } from "@vitnode/api/database/roles";
import { resolveRoleNames } from "@vitnode/api/lib/resolve-role-names";
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  ne,
  or,
  sql,
} from "drizzle-orm";

import { buildRoute } from "@/api/builders";
import { json } from "@/api/modules/forum/lib/json-response";
import { loadForumsWithPrefixes } from "@/api/prefixes/library";
import { forum_prefix_aliases, forum_prefixes } from "@/database/prefixes";
import { forum_topics } from "@/database/topics";
import { staffPermissions } from "@/staff-permissions";

import {
  zodPrefixChoicesList,
  zodPrefixForums,
  zodPrefixListQuery,
  zodPrefixPage,
} from "./prefixes.schema";

const loadRoles = async (c: Context, ids: number[]) => {
  if (ids.length === 0) return new Map<number, never>();
  const [rows, names] = await Promise.all([
    c
      .get("db")
      .select({
        color: core_roles.color,
        id: core_roles.id,
        prefix: core_roles.prefix,
      })
      .from(core_roles)
      .where(inArray(core_roles.id, ids)),
    resolveRoleNames(c, ids),
  ]);

  return new Map(
    rows.map(role => [role.id, { ...role, name: names.get(role.id) ?? [] }]),
  );
};

export const listPrefixesRoute = buildRoute({
  adminStaffPermission: staffPermissions.admin.prefixes.canView,
  route: {
    method: "get",
    path: "/",
    description:
      "One page of the topic prefixes, with the forums that offer each, who may choose it and how many topics have it",
    request: { query: zodPrefixListQuery },
    responses: {
      200: json(zodPrefixPage, "Prefixes"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { forumIds, order, orderBy, page, pageSize, search } =
      c.req.valid("query");
    const db = c.get("db");
    const forums = await loadForumsWithPrefixes(db);
    const chosen = forumIds && new Set(forumIds.split(",").map(Number));
    const offered =
      chosen &&
      forums.flatMap(forum => (chosen.has(forum.id) ? forum.prefixIds : []));
    const term = search ? `%${search.replaceAll(/[%_\\]/g, "\\$&")}%` : null;
    const where = and(
      ne(forum_prefixes.status, "merged"),
      offered ? inArray(forum_prefixes.id, offered) : undefined,
      term
        ? or(
            ilike(forum_prefixes.slug, term),
            sql`exists (select 1 from jsonb_array_elements(${forum_prefixes.name}) entry where entry ->> 'value' ilike ${term})`,
          )
        : undefined,
    );
    const usage = db
      .select({ prefix: forum_topics.prefix, topics: count().as("topics") })
      .from(forum_topics)
      .groupBy(forum_topics.prefix)
      .as("usage");
    const topics = sql<number>`coalesce(${usage.topics}, 0)`.mapWith(Number);
    const direction = order === "asc" ? asc : desc;
    const column = {
      name: forum_prefixes.slug,
      topics,
      updatedAt: forum_prefixes.updatedAt,
    }[orderBy];

    const [[found], rows] = await Promise.all([
      db.select({ total: count() }).from(forum_prefixes).where(where),
      db
        .select({ prefix: forum_prefixes, topics })
        .from(forum_prefixes)
        .leftJoin(usage, eq(usage.prefix, forum_prefixes.id))
        .where(where)
        .orderBy(direction(column), asc(forum_prefixes.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
    ]);
    const ids = rows.map(({ prefix }) => prefix.id);
    const [aliases, roles] = await Promise.all([
      ids.length === 0
        ? []
        : db
            .select()
            .from(forum_prefix_aliases)
            .where(inArray(forum_prefix_aliases.prefixId, ids)),
      loadRoles(c, [
        ...new Set(rows.flatMap(({ prefix }) => prefix.roleIds ?? [])),
      ]),
    ]);

    return c.json(
      {
        page,
        pageSize,
        prefixes: rows.map(({ prefix, topics: used }) => ({
          aliases: aliases.flatMap(alias =>
            alias.prefixId === prefix.id ? [alias.slug] : [],
          ),
          color: prefix.color,
          forums: forums.flatMap(({ color, icon, id, name, prefixIds, slug }) =>
            prefixIds.includes(prefix.id)
              ? [{ color, icon, id, name, slug }]
              : [],
          ),
          icon: prefix.icon,
          id: prefix.id,
          name: prefix.name,
          roles: prefix.roleIds?.flatMap(id => roles.get(id) ?? []) ?? null,
          slug: prefix.slug,
          topics: used,
          updatedAt: prefix.updatedAt.toISOString(),
        })),
        total: found?.total ?? 0,
      },
      200,
    );
  },
});

/** Every forum, hidden ones included, for the prefix form and its filter. */
export const prefixForumsRoute = buildRoute({
  adminStaffPermission: staffPermissions.admin.prefixes.canView,
  route: {
    method: "get",
    path: "/forums",
    description: "The forums a prefix can be offered in",
    responses: {
      200: json(zodPrefixForums, "Forums"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c =>
    c.json(
      {
        forums: (await loadForumsWithPrefixes(c.get("db"))).map(
          ({ prefixIds: _prefixIds, ...forum }) => forum,
        ),
      },
      200,
    ),
});

/** Every prefix a forum can offer, for the pickers that list them all. */
export const prefixChoicesRoute = buildRoute({
  adminStaffPermission: staffPermissions.admin.prefixes.canView,
  route: {
    method: "get",
    path: "/choices",
    description: "Every prefix, by name",
    responses: {
      200: json(zodPrefixChoicesList, "Prefixes"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c =>
    c.json(
      {
        prefixes: await c
          .get("db")
          .select({
            color: forum_prefixes.color,
            icon: forum_prefixes.icon,
            id: forum_prefixes.id,
            name: forum_prefixes.name,
            slug: forum_prefixes.slug,
          })
          .from(forum_prefixes)
          .where(ne(forum_prefixes.status, "merged"))
          .orderBy(asc(forum_prefixes.slug)),
      },
      200,
    ),
});
