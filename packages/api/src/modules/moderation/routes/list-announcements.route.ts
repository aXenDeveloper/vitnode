import type { SQL } from "drizzle-orm";

import { z } from "@hono/zod-openapi";
import {
  and,
  count,
  desc,
  eq,
  exists,
  gt,
  gte,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";

import type { AnnouncementStatus } from "@/lib/announcements/const";

import { buildRoute } from "@/builders";
import {
  core_announcements,
  core_announcements_targets,
} from "@/database/announcements";
import {
  requireAnnouncementActor,
  viewableAnnouncementsCondition,
} from "@/lib/announcements/access";
import { loadAnnouncementRecords } from "@/lib/announcements/service";

import {
  announcementListQuery,
  announcementViewSchema,
} from "../announcements.schema";
import { serializeAnnouncements } from "../lib/announcements-view";
import { json } from "../moderation.schema";

const table = core_announcements;

/** The SQL of one derived status at `now` - the same rules as `deriveAnnouncementStatus`. */
export const announcementStatusCondition = (
  status: AnnouncementStatus | "all",
  now: Date,
): SQL | undefined => {
  const published = and(
    isNotNull(table.publishedAt),
    isNull(table.archivedAt),
  );
  const running = and(published, isNull(table.pausedAt));
  const notEnded = or(isNull(table.endsAt), gt(table.endsAt, now));
  switch (status) {
    case "all": {
      return undefined;
    }
    case "archived": {
      return isNotNull(table.archivedAt);
    }
    case "draft": {
      return and(isNull(table.publishedAt), isNull(table.archivedAt));
    }
    case "expired": {
      return and(running, lte(table.endsAt, now));
    }
    case "live": {
      return and(
        running,
        notEnded,
        or(isNull(table.startsAt), lte(table.startsAt, now)),
      );
    }
    case "paused": {
      return and(published, isNotNull(table.pausedAt));
    }
    case "scheduled": {
      return and(running, notEnded, gt(table.startsAt, now));
    }
  }
};

export const listAnnouncementsRoute = buildRoute({
  route: {
    method: "get",
    path: "/announcements",
    description:
      "Announcements the moderator may see, most recently changed first. Scoped ones show only when every target is inside the moderator's grants",
    request: { query: announcementListQuery },
    responses: {
      200: json(
        z.object({
          items: z.array(announcementViewSchema),
          page: z.number(),
          pageSize: z.number(),
          total: z.number(),
          serverNow: z.string(),
        }),
        "One page of announcements",
      ),
      401: { description: "Sign in first" },
      403: { description: "No announcement permission" },
    },
  },
  handler: async c => {
    const actor = await requireAnnouncementActor(c);
    const query = c.req.valid("query");
    const now = new Date();
    const targets = core_announcements_targets;
    const scopeCondition =
      query.scope === undefined
        ? undefined
        : query.scope === "site"
          ? eq(table.placement, "site")
          : exists(
              c
                .get("db")
                .select({ one: sql`1` })
                .from(targets)
                .where(
                  and(
                    eq(targets.announcementId, table.id),
                    eq(targets.family, query.scope),
                  ),
                ),
            );
    const needle = query.search?.replaceAll(/[\\%_]/g, char => `\\${char}`);
    const where = and(
      await viewableAnnouncementsCondition(c, actor.set),
      announcementStatusCondition(query.status, now),
      scopeCondition,
      query.authorId ? eq(table.authorId, query.authorId) : undefined,
      needle
        ? sql`${table.title}::text ilike ${`%${needle}%`}`
        : undefined,
      query.from ? gte(table.startsAt, new Date(query.from)) : undefined,
      query.to ? lte(table.startsAt, new Date(query.to)) : undefined,
    );

    const db = c.get("db");
    const [[totalRow], rows] = await Promise.all([
      db.select({ value: count() }).from(table).where(where),
      db
        .select({ id: table.id })
        .from(table)
        .where(where)
        .orderBy(desc(table.updatedAt), desc(table.id))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
    ]);
    const records = await loadAnnouncementRecords(
      db,
      rows.map(row => row.id),
    );

    return c.json(
      {
        items: await serializeAnnouncements(c, actor, records, now),
        page: query.page,
        pageSize: query.pageSize,
        serverNow: now.toISOString(),
        total: totalRow?.value ?? 0,
      },
      200,
    );
  },
});
