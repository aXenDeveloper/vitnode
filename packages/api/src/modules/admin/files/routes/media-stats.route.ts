import { z } from "@hono/zod-openapi";
import { desc, eq, sql, type SQL } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_files as files } from "@/database/files";
import { core_users } from "@/database/users";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json } from "@/modules/openapi";

const groups = z.array(
  z.object({ name: z.string(), bytes: z.number(), files: z.number() }),
);
export const mediaStatsRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.files.canViewUsage,
  route: {
    method: "get",
    path: "/media/stats",
    description:
      "Storage used by files, revisions and trash. Top ten groups and a 30-day history of remaining uploads.",
    responses: {
      200: json(
        z.object({
          total: z.number(),
          count: z.number(),
          trash: z.number(),
          versions: z.number(),
          duplicates: z.number(),
          plugins: groups,
          users: groups,
          roles: groups,
          types: groups,
          largest: groups,
          days: groups,
        }),
        "Stored bytes",
      ),
      403: { description: "Missing report permission" },
    },
  },
  handler: async c => {
    const db = c.get("db");
    const bytes = sql<number>`coalesce(sum(${files.size}),0)`.mapWith(Number);
    const grouped = (group: SQL<string>, daily = false) =>
      db
        .select({
          name: group,
          bytes,
          files: sql<number>`count(*)`.mapWith(Number),
        })
        .from(files)
        .leftJoin(core_users, eq(files.userId, core_users.id))
        .where(daily ? sql`${files.createdAt}>=current_date-29` : undefined)
        .groupBy(group)
        .orderBy(desc(daily ? group : bytes))
        .limit(daily ? 30 : 10);
    const [[totals], dupes, plugins, users, roles, types, largest, days] =
      await Promise.all([
        db
          .select({
            total: bytes,
            count: sql<number>`count(*)`.mapWith(Number),
            trash:
              sql<number>`coalesce(sum(${files.size}) filter(where ${files.mediaTrashedAt} is not null),0)`.mapWith(
                Number,
              ),
            versions:
              sql<number>`coalesce(sum(${files.size}) filter(where ${files.mediaVersionOf} is not null),0)`.mapWith(
                Number,
              ),
          })
          .from(files),
        db.execute<{ n: string }>(
          sql`select coalesce(sum(repeat_bytes),0) as n from (select sum(size)-max(size) as repeat_bytes from ${files} where fingerprint is not null group by "userId",fingerprint,visibility having count(*)>1) d`,
        ),
        grouped(sql`coalesce(${files.pluginId},'—')`),
        grouped(sql`coalesce(${core_users.name},'—')`),
        grouped(sql`coalesce('#'||${core_users.roleId}::text,'—')`),
        grouped(sql`coalesce(${files.mimeType},'—')`),
        db
          .select({
            name: sql<string>`'#' || ${files.id}::text || ' · ' || ${files.name}`,
            bytes: files.size,
            files: sql<number>`1`,
          })
          .from(files)
          .orderBy(desc(files.size))
          .limit(10),
        grouped(sql`to_char(${files.createdAt},'YYYY-MM-DD')`, true),
      ]);
    c.header("Cache-Control", "private, no-store");
    return c.json(
      {
        ...totals,
        duplicates: Number([...dupes][0]?.n ?? 0),
        plugins,
        users,
        roles,
        types,
        largest,
        days,
      },
      200,
    );
  },
});
