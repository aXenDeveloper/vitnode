import { z } from "@hono/zod-openapi";
import { desc, eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_legal_versions } from "@/database/legal";
import { LEGAL_PAGE_CACHE_TAG, zodLegalVersionDetail } from "@/lib/legal";
import { legalVersionSummaryOf, loadLegalSnapshot } from "@/lib/legal.server";
import { setPageCacheTags } from "@/lib/page-cache";

import {
  comparisonLanguage,
  legalPublicCacheControl,
  legalVersionDetailOf,
  readLegalVersion,
} from "../lib/read";
import {
  zodLegalComparison,
  zodLegalCurrent,
  zodLegalHistory,
  zodLegalKindParam,
  zodLegalLocaleQuery,
  zodLegalNotFound,
  zodLegalVersionParam,
} from "../lib/schema";

const notFound = {
  content: { "application/json": { schema: zodLegalNotFound } },
  description: "No announced version with that number",
};

/**
 * The current text of a legal document and the upcoming version, if one is
 * announced. Read with the database clock on every request, so an upcoming
 * version is served the moment it becomes effective; shared caches may keep
 * the answer at most 60 seconds and never past the activation time.
 */
export const currentLegalDocumentRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "get",
    description:
      "The effective version of the Terms of Service or Privacy Policy in the requested language (else its frozen default), and the upcoming version if one is announced.",
    path: "/{kind}",
    request: { params: zodLegalKindParam, query: zodLegalLocaleQuery },
    responses: {
      200: {
        content: { "application/json": { schema: zodLegalCurrent } },
        description:
          "The current document; `effective` is `null` until the first version takes effect",
      },
    },
  },
  handler: async c => {
    const { kind } = c.req.valid("param");
    const { locale } = c.req.valid("query");
    const snapshot = await loadLegalSnapshot(c);
    const state = snapshot[kind];
    const row = state.effective
      ? await readLegalVersion(c.get("db"), kind, state.effective.version)
      : undefined;
    const upcomingRow = state.upcoming
      ? await readLegalVersion(c.get("db"), kind, state.upcoming.version)
      : undefined;
    const language = locale ?? c.get("i18n").resolveLocale();

    setPageCacheTags(c, [LEGAL_PAGE_CACHE_TAG]);
    c.header(
      "Cache-Control",
      legalPublicCacheControl(state.upcoming, snapshot.now),
    );

    return c.json(
      {
        effective: row ? legalVersionDetailOf(row, snapshot, language) : null,
        upcoming: upcomingRow
          ? legalVersionSummaryOf(upcomingRow, state, snapshot.now, language)
          : null,
      },
      200,
    );
  },
});

/** Every announced version of a document, newest first. Drafts never appear. */
export const legalHistoryRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "get",
    description:
      "Every announced version of a legal document, newest first, with its effective date and status.",
    path: "/{kind}/versions",
    request: { params: zodLegalKindParam, query: zodLegalLocaleQuery },
    responses: {
      200: {
        content: { "application/json": { schema: zodLegalHistory } },
        description: "History",
      },
    },
  },
  handler: async c => {
    const { kind } = c.req.valid("param");
    const { locale } = c.req.valid("query");
    const snapshot = await loadLegalSnapshot(c);
    const rows = await c
      .get("db")
      .select()
      .from(core_legal_versions)
      .where(eq(core_legal_versions.kind, kind))
      .orderBy(desc(core_legal_versions.version));
    const language = locale ?? c.get("i18n").resolveLocale();

    setPageCacheTags(c, [LEGAL_PAGE_CACHE_TAG]);
    c.header(
      "Cache-Control",
      legalPublicCacheControl(snapshot[kind].upcoming, snapshot.now),
    );

    return c.json(
      {
        versions: rows.map(row =>
          legalVersionSummaryOf(row, snapshot[kind], snapshot.now, language),
        ),
      },
      200,
    );
  },
});

/** One announced version's frozen text, by its permanent number. */
export const legalVersionRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "get",
    description:
      "One announced version of a legal document by number: a permanent link that keeps working after later releases.",
    path: "/{kind}/versions/{version}",
    request: { params: zodLegalVersionParam, query: zodLegalLocaleQuery },
    responses: {
      200: {
        content: { "application/json": { schema: zodLegalVersionDetail } },
        description: "The version",
      },
      404: notFound,
    },
  },
  handler: async c => {
    const { kind, version } = c.req.valid("param");
    const { locale } = c.req.valid("query");
    const row = await readLegalVersion(c.get("db"), kind, version);
    if (!row) return c.json({ code: "NOT_FOUND" as const }, 404);
    const snapshot = await loadLegalSnapshot(c);

    c.header(
      "Cache-Control",
      legalPublicCacheControl(snapshot[kind].upcoming, snapshot.now),
    );

    return c.json(
      legalVersionDetailOf(
        row,
        snapshot,
        locale ?? c.get("i18n").resolveLocale(),
      ),
      200,
    );
  },
});

/**
 * A version and an earlier one in the same language, for the comparison
 * page. `from` defaults to the preceding announced version.
 */
export const legalChangesRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "get",
    description:
      "A version and an earlier one (default: the preceding version) in one shared language, for a block comparison. `before` is `null` for the first version.",
    path: "/{kind}/versions/{version}/changes",
    request: {
      params: zodLegalVersionParam,
      query: zodLegalLocaleQuery.extend({
        from: z.coerce.number().int().min(1).optional(),
      }),
    },
    responses: {
      200: {
        content: { "application/json": { schema: zodLegalComparison } },
        description: "Both versions",
      },
      404: notFound,
    },
  },
  handler: async c => {
    const { kind, version } = c.req.valid("param");
    const { from, locale } = c.req.valid("query");
    const db = c.get("db");
    const after = await readLegalVersion(db, kind, version);
    const fromVersion = from ?? version - 1;
    if (!after || fromVersion >= version) {
      return c.json({ code: "NOT_FOUND" as const }, 404);
    }
    const before =
      fromVersion >= 1
        ? await readLegalVersion(db, kind, fromVersion)
        : undefined;
    const snapshot = await loadLegalSnapshot(c);
    const { languageCode, mismatch } = comparisonLanguage(
      before,
      after,
      locale ?? c.get("i18n").resolveLocale(),
    );

    c.header(
      "Cache-Control",
      legalPublicCacheControl(snapshot[kind].upcoming, snapshot.now),
    );

    return c.json(
      {
        after: legalVersionDetailOf(after, snapshot, languageCode),
        before: before
          ? legalVersionDetailOf(before, snapshot, languageCode)
          : null,
        languageMismatch: mismatch,
      },
      200,
    );
  },
});
