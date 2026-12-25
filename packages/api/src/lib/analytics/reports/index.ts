/** Builds any report in its one envelope, from one cutoff. */
import type { Context } from "hono";

import { createHash } from "node:crypto";

import type { AnalyticsAccess } from "../access";
import type {
  AnalyticsBreakdown,
  AnalyticsCoverage,
  AnalyticsReport,
  AnalyticsReportId,
} from "../contract";
import type { AnalyticsReportBuilder, AnalyticsReportContext } from "./context";
import type { AnalyticsPlan } from "./plan";

import {
  ANALYTICS_PAGED_BREAKDOWN,
  ANALYTICS_PAGE_SIZE,
  ANALYTICS_VERSION,
} from "../contract";
import { coveredSince, coverageOf, loadAnalyticsCoverage } from "../coverage";
import { loadAnalyticsStatus } from "../refresh";
import { buildContentReport } from "./content";
import { itemsBreakdown } from "./content-breakdowns";
import { filterAnalyticsSources } from "./context";
import { buildForumReport, forumBreakdown, readForumSections } from "./forum";
import { buildMembersReport } from "./members";
import { buildModerationReport } from "./moderation";
import { buildOverviewReport } from "./overview";
import { buildRetentionReport } from "./retention";

const BUILDERS: Record<AnalyticsReportId, AnalyticsReportBuilder> = {
  content: buildContentReport,
  forum: buildForumReport,
  members: buildMembersReport,
  moderation: buildModerationReport,
  overview: buildOverviewReport,
  retention: buildRetentionReport,
};

/** `null` when a filter names something this admin may not see, or nothing. */
export const loadAnalyticsReportContext = async (
  c: Context,
  access: AnalyticsAccess,
  plan: AnalyticsPlan,
): Promise<AnalyticsReportContext | null> => {
  const filtered = filterAnalyticsSources(access, plan);
  if (!filtered) return null;

  return {
    ...filtered,
    access,
    c,
    coverage: await loadAnalyticsCoverage(c.get("db")),
    plan,
    sectionsPageSize: ANALYTICS_PAGE_SIZE,
  };
};

/**
 * A fingerprint of the numbers. The rows of the ranked table are left out, so
 * sorting it, opening its next page or reading it in another language does not
 * make a report look changed; its totals are in. Names are left out too.
 */
export const analyticsRevision = (
  report: Omit<AnalyticsReport, "cutoff" | "revision" | "status" | "version">,
): string => {
  const paged = ANALYTICS_PAGED_BREAKDOWN[report.report]?.id;
  const breakdowns = report.breakdowns.map(({ id, rows, total }) => ({
    id,
    rows:
      id === paged
        ? null
        : rows
            .map(({ cells, key }) => ({ cells, key }))
            .sort((a, b) => (a.key < b.key ? -1 : 1)),
    total,
  }));

  return createHash("sha256")
    .update(JSON.stringify({ ...report, breakdowns }))
    .digest("hex");
};

export const buildAnalyticsReport = async (
  context: AnalyticsReportContext,
): Promise<AnalyticsReport> => {
  const { c, coverage, plan } = context;
  const [body, status] = await Promise.all([
    BUILDERS[plan.report](context),
    loadAnalyticsStatus(c.get("db")),
  ]);
  const { collected, notices, ...panels } = body;
  const readsContent =
    plan.report !== "retention" && plan.report !== "moderation";
  const report = {
    ...panels,
    coverage: collected.map((id): AnalyticsCoverage => ({
      current: coverageOf(coverage, id, plan.range),
      id,
      previous: plan.previous && coverageOf(coverage, id, plan.previous),
      since: coveredSince(coverage, id),
    })),
    filters: {
      compare: plan.compare,
      grain: plan.grain,
      grainMode: plan.grainMode,
      section: plan.section,
      type: plan.type,
    },
    notices: [
      ...new Set([
        // One section on its own adds up; only the table of them all does not.
        ...notices.filter(
          notice => notice !== "multiple_sections" || plan.section === null,
        ),
        ...(readsContent && context.restricted
          ? (["restricted_content"] as const)
          : []),
      ]),
    ],
    previousRange: plan.previous,
    range: plan.range,
    report: plan.report,
  };

  return {
    ...report,
    cutoff: plan.cutoff.toISOString(),
    revision: analyticsRevision(report),
    status,
    version: ANALYTICS_VERSION,
  };
};

/** One page of the report's ranked table, or `null` when it has none. */
export const buildAnalyticsBreakdown = async (
  context: AnalyticsReportContext,
  page: number,
): Promise<AnalyticsBreakdown | null> => {
  switch (ANALYTICS_PAGED_BREAKDOWN[context.plan.report]?.id) {
    case "items":
      return await itemsBreakdown(context, page);
    case "sections":
      return forumBreakdown(context, await readForumSections(context), page);
    default:
      return null;
  }
};
