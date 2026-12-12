import type { Context } from "hono";

import { and, count, gte, sql } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_content_submissions } from "@/database/content-submissions";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { spamAdapterOf } from "@/lib/moderation/spam/check";
import { SPAM_CHECK_RETENTION_DAYS } from "@/lib/moderation/spam/const";
import { readSpamSettings } from "@/lib/moderation/spam/settings";
import { json } from "@/modules/moderation/moderation.schema";

import { spamStatusSchema } from "../spam.schema";

const loadStats = async (c: Context) => {
  const since = new Date(
    Date.now() - SPAM_CHECK_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  );
  const rows = await c
    .get("db")
    .select({
      status: core_content_submissions.status,
      value: count(),
    })
    .from(core_content_submissions)
    .where(
      and(
        gte(core_content_submissions.createdAt, since),
        sql`${core_content_submissions.filterReasons} @> '[{"code":"spam_suspected"}]'::jsonb`,
      ),
    )
    .groupBy(core_content_submissions.status);
  const of = (status: string) =>
    rows.find(row => row.status === status)?.value ?? 0;

  return {
    approved: of("approved"),
    caught: rows.reduce((total, row) => total + row.value, 0),
    pending: of("pending"),
    rejected: of("rejected"),
  };
};

export const showSpamAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.spam_settings.canView,
  route: {
    method: "get",
    path: "/",
    description:
      "The spam service status, the trust threshold and what was caught in the last 30 days (Admin only)",
    responses: {
      200: json(spamStatusSchema, "Spam protection status"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const adapter = spamAdapterOf(c);
    const { lastError, lastErrorAt, ...settings } = await readSpamSettings(c);

    return c.json(
      {
        adapter: {
          configured: adapter !== null,
          learns: typeof adapter?.report === "function",
          name: adapter?.name ?? null,
        },
        lastError:
          lastError && lastErrorAt
            ? { at: lastErrorAt, message: lastError }
            : null,
        settings,
        stats: await loadStats(c),
      },
      200,
      { "Cache-Control": "private, no-store" },
    );
  },
});
