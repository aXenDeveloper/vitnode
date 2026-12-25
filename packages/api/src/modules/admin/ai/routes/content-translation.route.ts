import { and, count, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { buildRoute } from "@/builders";
import {
  core_content_ai_translation_jobs,
  core_content_ai_translations,
} from "@/database/content-translations";
import { core_languages } from "@/database/languages";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { contentTranslationSpendUsd } from "@/lib/content-translation/budget";
import {
  contentTranslationModelReady,
  readContentTranslationSettings,
  saveContentTranslationSettings,
} from "@/lib/content-translation/settings";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json, jsonBody } from "@/modules/openapi";

import { countWhere } from "../../status-counts";
import { zodDecimalString } from "../ai.schema";

const zodContentTranslationSettings = z.object({
  enabled: z.boolean(),
  locales: z.array(z.string().min(2).max(32)).max(50),
  monthlyBudgetUsd: zodDecimalString.nullable(),
  retentionDays: z.number().int().min(1).max(3650),
  userHourlyLimit: z.number().int().min(1).max(10_000),
});

const zodContentTranslationAdminResponse = zodContentTranslationSettings.extend(
  {
    /** The site's languages, to pick the allowlist from. */
    languages: z.array(z.object({ code: z.string(), name: z.string() })),
    /** A priced model with the needed capabilities can translate now. */
    modelReady: z.boolean(),
    /** Background AI runs the site may start in a minute, from the AI settings. */
    requestsPerMinute: z.number().int(),
    stats: z.object({
      averageLatencyMs: z.number().nullable(),
      failed: z.number().int(),
      generated: z.number().int(),
      pending: z.number().int(),
      skipped: z.number().int(),
      spentUsd: z.string(),
      stored: z.number().int(),
      waitingBudget: z.number().int(),
    }),
  },
);

export const getContentTranslationAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.ai.canView,
  route: {
    method: "get",
    description:
      "Automatic translation settings, and this month's translation usage.",
    path: "/content-translation",
    responses: {
      200: json(
        zodContentTranslationAdminResponse,
        "Automatic translation settings and usage",
      ),
    },
  },
  handler: async c => {
    const db = c.get("db");
    const aiSettings = c.get("ai").ledger().loadSettings();
    const [
      settings,
      modelReady,
      { spentUsd, periodStart },
      { systemRequestsPerMinute },
    ] = await Promise.all([
      readContentTranslationSettings(db),
      contentTranslationModelReady(c, aiSettings),
      contentTranslationSpendUsd(c, aiSettings),
      aiSettings,
    ]);
    const jobs = core_content_ai_translation_jobs;

    // Counts follow status updates. Latency follows completion time.
    const updated = gte(jobs.updatedAt, periodStart);
    const completed = eq(jobs.status, "completed");
    const finished = and(completed, gte(jobs.completedAt, periodStart));
    const [languages, [stored], [states]] = await Promise.all([
      db
        .select({ code: core_languages.code, name: core_languages.name })
        .from(core_languages),
      db
        .select({ total: count() })
        .from(core_content_ai_translations)
        .where(isNull(core_content_ai_translations.supersededAt)),
      db
        .select({
          averageLatencyMs:
            sql`avg(extract(epoch from (${jobs.completedAt} - ${jobs.requestedAt})) * 1000) filter (where ${finished})`.mapWith(
              (value): null | number =>
                value == null ? null : Math.round(Number(value)),
            ),
          failed: countWhere(updated, eq(jobs.status, "failed")),
          generated: countWhere(updated, completed),
          pending: countWhere(
            updated,
            inArray(jobs.status, ["pending", "running"]),
          ),
          skipped: countWhere(updated, eq(jobs.status, "skipped")),
          waitingBudget: countWhere(updated, eq(jobs.status, "waiting_budget")),
        })
        .from(jobs)
        .where(or(updated, finished)),
    ]);

    return c.json(
      {
        ...settings,
        languages,
        modelReady,
        requestsPerMinute: systemRequestsPerMinute,
        stats: {
          ...states,
          spentUsd,
          stored: stored?.total ?? 0,
        },
      },
      200,
    );
  },
});

export const updateContentTranslationAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.ai.canManage,
  route: {
    method: "put",
    description: "Update the automatic translation settings.",
    path: "/content-translation",
    request: {
      body: jsonBody(zodContentTranslationSettings),
    },
    responses: {
      200: json(z.object({ ok: z.literal(true) }), "Saved"),
    },
  },
  handler: async c => {
    const body = c.req.valid("json");
    const values = { ...body, locales: [...new Set(body.locales)] };

    await c.get("db").transaction(async tx => {
      const before = await readContentTranslationSettings(tx);
      await saveContentTranslationSettings(tx, values);
      const changes = auditDiff({
        after: values,
        before,
        include: Object.keys(values) as (keyof typeof values)[],
      });
      if (changes) {
        await writeAuditLog(
          c,
          {
            action: "settings.updated",
            changes,
            target: {
              id: "content-translation",
              label: "Automatic translation",
              type: "settings",
            },
          },
          tx,
        );
      }
    });

    return c.json({ ok: true as const }, 200);
  },
});
