import { z } from "@hono/zod-openapi";
import { desc, eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_legal_documents, core_legal_versions } from "@/database/legal";
import {
  LEGAL_PAGE_CACHE_TAG,
  legalVersionStatus,
  zodLegalVersionDetail,
} from "@/lib/legal";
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
  description:
    "No announced version with that number, or it is archived (archived versions are read in the AdminCP only)",
};

/**
 * Footer links exist from the first announcement, including a scheduled one.
 * The two control rows already carry that information. Neither drafts nor
 * the change from upcoming to effective affect which links to show.
 */
export const legalLinksRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "get",
    description: "Which legal documents have an announced version.",
    path: "/links",
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ privacy: z.boolean(), terms: z.boolean() }),
          },
        },
        description: "Available legal links, independent of language",
      },
    },
  },
  handler: async c => {
    const documents = await c
      .get("db")
      .select({
        kind: core_legal_documents.kind,
        lastVersion: core_legal_documents.lastVersion,
      })
      .from(core_legal_documents);
    const links = { privacy: false, terms: false };
    for (const { kind, lastVersion } of documents)
      links[kind] = lastVersion > 0;
    setPageCacheTags(c, [LEGAL_PAGE_CACHE_TAG]);
    c.header("Cache-Control", "public, max-age=60, s-maxage=60");

    return c.json(links, 200);
  },
});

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

/**
 * The public versions of a document, newest first: the effective one and the
 * upcoming one. Drafts never appear; archived versions are AdminCP-only.
 */
export const legalHistoryRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "get",
    description:
      "The effective and upcoming versions of a legal document, newest first, with their effective dates and status. Archived versions are not listed.",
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
    const [snapshot, rows] = await Promise.all([
      loadLegalSnapshot(c),
      c
        .get("db")
        .select()
        .from(core_legal_versions)
        .where(eq(core_legal_versions.kind, kind))
        .orderBy(desc(core_legal_versions.version)),
    ]);
    const language = locale ?? c.get("i18n").resolveLocale();

    setPageCacheTags(c, [LEGAL_PAGE_CACHE_TAG]);
    c.header(
      "Cache-Control",
      legalPublicCacheControl(snapshot[kind].upcoming, snapshot.now),
    );

    return c.json(
      {
        versions: rows
          .map(row =>
            legalVersionSummaryOf(row, snapshot[kind], snapshot.now, language),
          )
          .filter(version => version.status !== "archived"),
      },
      200,
    );
  },
});

/**
 * One public version's frozen text by number: the effective or the upcoming
 * one. An archived version answers 404 (it is read in the AdminCP only).
 */
export const legalVersionRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "get",
    description:
      "The effective or upcoming version of a legal document by number. Archived versions answer 404.",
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
    const detail = legalVersionDetailOf(
      row,
      snapshot,
      locale ?? c.get("i18n").resolveLocale(),
    );
    if (detail.status === "archived") {
      return c.json({ code: "NOT_FOUND" as const }, 404);
    }

    c.header(
      "Cache-Control",
      legalPublicCacheControl(snapshot[kind].upcoming, snapshot.now),
    );

    return c.json(detail, 200);
  },
});

/**
 * A public version and an earlier one in the same language, for the
 * comparison page. `from` defaults to the preceding announced version and may
 * be archived (it is what changed); the compared version itself may not.
 */
export const legalChangesRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "get",
    description:
      "The effective or upcoming version and an earlier one (default: the preceding version) in one shared language, for a block comparison. `before` is `null` for the first version. An archived version answers 404.",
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
    const status = legalVersionStatus(
      after,
      snapshot[kind].effective?.version ?? null,
      snapshot.now,
    );
    if (status === "archived") {
      return c.json({ code: "NOT_FOUND" as const }, 404);
    }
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
