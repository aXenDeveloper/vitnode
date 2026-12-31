import { z } from "@hono/zod-openapi";
import { and, count, desc, eq, gte, inArray, or, sql } from "drizzle-orm";

import { buildRoute } from "@/builders";
import {
  contentSearchAllowedScopes,
  verifyContentSearchHits,
} from "@/content/access/server/search";
import { core_roles } from "@/database/roles";
import { core_search_index as idx } from "@/database/search";
import { core_users } from "@/database/users";
import { loadPublicPeople, zodPublicPerson } from "@/lib/public-people";
import { resolveRoleNames } from "@/lib/resolve-role-names";
import { PRESENCE_BATCH_MAX_USERS } from "@/lib/user-presence";
import { UserPresenceModel } from "@/models/user-presence";
import { json, jsonBody } from "@/modules/openapi";

const ids = z.array(z.number().int().positive().max(2147483647)).max(25);
const language = z.string().max(32);
const headers = { "Cache-Control": "private, no-store" };

export const communityPeopleRoute = buildRoute({
  route: {
    method: "post",
    path: "/community/people",
    description: "Visible community members and public profile roles.",
    request: {
      body: jsonBody(
        z.object({
          roles: ids,
          hours: z.union([
            z.literal(0),
            z.literal(24),
            z.literal(48),
            z.literal(72),
          ]),
          legend: z.boolean(),
        }),
      ),
    },
    responses: {
      200: json(
        z.object({
          people: z.array(
            z.object({ person: zodPublicPerson, online: z.boolean() }),
          ),
          roles: z.array(
            z.object({
              id: z.number(),
              color: z.string().nullable(),
              names: z.array(
                z.object({ languageCode: z.string(), name: z.string() }),
              ),
            }),
          ),
        }),
        "Public widget information",
      ),
    },
  },
  handler: async c => {
    const { roles, hours, legend } = c.req.valid("json");
    const db = c.get("db");
    const filter = roles.length ? inArray(core_users.roleId, roles) : undefined;
    if (legend) {
      const rows = await db
        .selectDistinct({ id: core_roles.id, color: core_roles.color })
        .from(core_users)
        .innerJoin(core_roles, eq(core_roles.id, core_users.roleId))
        .where(filter)
        .orderBy(core_roles.id)
        .limit(100);
      const names = await resolveRoleNames(
        c,
        rows.map(row => row.id),
      );
      return c.json(
        {
          people: [],
          roles: rows.map(row => ({ ...row, names: names.get(row.id) ?? [] })),
        },
        200,
        headers,
      );
    }
    const rows = await db
      .select({ id: core_users.id })
      .from(core_users)
      .where(
        and(
          filter,
          gte(
            core_users.lastSeenAt,
            new Date(Date.now() - (hours || 1) * 3600000),
          ),
        ),
      )
      .orderBy(desc(core_users.lastSeenAt), desc(core_users.id))
      .limit(PRESENCE_BATCH_MAX_USERS);
    const presence = await new UserPresenceModel(c).getMany({
      userIds: rows.map(row => row.id),
      viewer: { type: "moderator", user: null },
    });
    const publicRows = rows
      .flatMap(({ id }) => {
        const state = presence.get(id);
        if (
          !state ||
          state.status === "hidden" ||
          state.isHidden ||
          (!hours && state.status !== "online")
        )
          return [];
        return [{ id, online: state.status === "online" }];
      })
      .slice(0, 20);
    const people = await loadPublicPeople(
      c,
      publicRows.map(row => row.id),
    );
    return c.json(
      {
        roles: [],
        people: publicRows.flatMap(({ id, online }) => {
          const person = people.get(id);
          return person ? [{ person, online }] : [];
        }),
      },
      200,
      headers,
    );
  },
});

const item = z.object({
  itemType: z.string().min(1).max(100),
  itemId: z.string().min(1).max(64),
});
const link = item.extend({ url: z.string().nullable(), title: z.string() });

export const communityContentRoute = buildRoute({
  route: {
    method: "post",
    path: "/community/content",
    description:
      "Visible recent activity, statistics or a reader's ordered content references.",
    request: {
      body: jsonBody(
        z.object({
          lang: language,
          types: z.string().max(300),
          mode: z.enum([
            "recent-activity",
            "recently-viewed",
            "community-stats",
          ]),
          items: z.array(item).max(20),
        }),
      ),
    },
    responses: {
      200: json(
        z.object({
          members: z.number(),
          total: z.number(),
          links: z.array(link),
        }),
        "Community content",
      ),
    },
  },
  handler: async c => {
    const { lang, mode, items, types } = c.req.valid("json");
    const db = c.get("db");
    if (mode === "recently-viewed") {
      if (!items.length)
        return c.json({ members: 0, total: 0, links: [] }, 200, headers);
      const allowed = await contentSearchAllowedScopes(c);
      const rows = await db
        .select({
          itemType: idx.itemType,
          itemId: idx.itemId,
          title: idx.title,
          url: idx.url,
          languageCode: idx.languageCode,
        })
        .from(idx)
        .where(
          and(
            eq(idx.isPublic, true),
            eq(idx.isHidden, false),
            inArray(idx.languageCode, ["", lang]),
            allowed
              ? sql`${idx.accessScopes} <@ ${sql.param(allowed)}::text[]`
              : undefined,
            or(
              ...items.map(ref =>
                and(eq(idx.itemType, ref.itemType), eq(idx.itemId, ref.itemId)),
              ),
            ),
          ),
        )
        .limit(40);
      const { kept } = await verifyContentSearchHits(c, rows);
      const links = items.flatMap(ref => {
        const found = kept.find(
          hit => hit.itemId === ref.itemId && hit.itemType === ref.itemType,
        );
        return found ? [{ ...ref, title: found.title, url: found.url }] : [];
      });
      return c.json({ members: 0, total: links.length, links }, 200, headers);
    }
    const stats = mode === "community-stats";
    const result = await c.get("search").search({
      first: stats ? 1 : 20,
      sort: "newest",
      includePrivate: false,
      languageCode: lang,
      itemTypes: types.trim()
        ? types
            .split(",")
            .map(value => value.trim())
            .filter(Boolean)
        : undefined,
    });
    const members = stats
      ? ((await db.select({ n: count() }).from(core_users))[0]?.n ?? 0)
      : 0;
    const links = stats
      ? []
      : result.edges
          .filter(row => row.isPublic && !row.isHidden)
          .map(({ title, url, itemId, itemType }) => ({
            title,
            url,
            itemId: String(itemId),
            itemType,
          }));
    return c.json(
      { members, total: result.pageInfo.totalCount, links },
      200,
      headers,
    );
  },
});
