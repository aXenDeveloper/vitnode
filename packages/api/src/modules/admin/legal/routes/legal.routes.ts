import { z } from "@hono/zod-openapi";
import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { createElement } from "react";
import { createTranslator } from "use-intl";

import { buildRoute } from "@/builders";
import { dispatchLegalRevalidation } from "@/content/server/revalidate-bridge";
import {
  core_legal_acceptances,
  core_legal_email_campaigns,
  core_legal_email_deliveries,
  core_legal_versions,
  LEGAL_DELIVERY_STATUSES,
} from "@/database/legal";
import { core_users } from "@/database/users";
import {
  legalDraftSavedEvent,
  legalVersionAnnouncedEvent,
} from "@/events/legal";
import { writeAuditLog } from "@/lib/audit/write";
import { CONFIG } from "@/lib/config";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  LEGAL_PAGE_CACHE_TAG,
  legalComparePath,
  legalVersionPath,
  pickLegalTranslation,
  zodLegalAnnounce,
  zodLegalDocumentKind,
  zodLegalDraftSave,
} from "@/lib/legal";
import {
  announceLegalDraft,
  readLegalDraft,
  saveLegalDraft,
  throwLegalWriteError,
} from "@/lib/legal-publish.server";
import { forgetLegalSnapshot, readLegalClock } from "@/lib/legal.server";
import { invalidatePageCacheTags } from "@/lib/page-cache";
import {
  legalCampaignDedupeKey,
  legalCampaignTask,
} from "@/modules/legal/tasks/campaign.task";

import {
  zodAdminLegalDraft,
  zodAdminLegalOverview,
  zodAdminLegalVersionDetail,
  zodLegalAdminError,
} from "../legal.schema";
import {
  findLegalVersionId,
  loadAdminLegalOverview,
  loadAdminLegalVersions,
} from "../overview";

const { legal } = coreStaffPermissions.admin;

const kindParam = z.object({ kind: zodLegalDocumentKind });
const versionParam = z.object({
  kind: zodLegalDocumentKind,
  version: z.coerce.number().int().min(1),
});

const errorResponse = (description: string) => ({
  content: { "application/json": { schema: zodLegalAdminError } },
  description,
});

const adminUserOf = (admin: null | undefined | { user: { id: number } }) => {
  if (!admin) throw new HTTPException(403);

  return admin.user;
};

/** Effective, upcoming, draft, history and aggregate email counts of both documents. */
export const showLegalOverviewAdminRoute = buildRoute({
  adminStaffPermission: legal.canView,
  route: {
    method: "get",
    description:
      "Both legal documents: effective and upcoming versions, the draft, the history and aggregate delivery and acceptance counts (Admin only).",
    path: "/",
    responses: {
      200: {
        content: { "application/json": { schema: zodAdminLegalOverview } },
        description: "Overview",
      },
    },
  },
  handler: async c => c.json(await loadAdminLegalOverview(c), 200),
});

/** The draft with its translations, straight from Postgres. */
export const showLegalDraftAdminRoute = buildRoute({
  adminStaffPermission: legal.canView,
  route: {
    method: "get",
    description:
      "The editable draft of a legal document with every translation (Admin only).",
    path: "/{kind}/draft",
    request: { params: kindParam },
    responses: {
      200: {
        content: { "application/json": { schema: zodAdminLegalDraft } },
        description: "Draft",
      },
    },
  },
  handler: async c => {
    const { kind } = c.req.valid("param");
    const db = c.get("db");
    const draft = await readLegalDraft(db, kind);
    const [updatedBy] =
      draft.updatedById === null
        ? []
        : await db
            .select({ id: core_users.id, name: core_users.name })
            .from(core_users)
            .where(eq(core_users.id, draft.updatedById))
            .limit(1);

    return c.json(
      {
        announcedVersion: draft.announcedVersion,
        effectiveAt: draft.effectiveAt,
        revision: draft.revision,
        sourceVersion: draft.sourceVersion,
        termsAction: draft.termsAction,
        translations: draft.translations,
        updatedAt: draft.updatedAt,
        updatedBy: updatedBy ?? null,
      },
      200,
    );
  },
});

/** Saves the draft against the revision it was loaded at. */
export const saveLegalDraftAdminRoute = buildRoute({
  adminStaffPermission: legal.canEdit,
  route: {
    method: "put",
    description:
      "Save the draft of a legal document against the revision the form was loaded at; a stale revision answers 409 STALE_DRAFT (Admin only).",
    path: "/{kind}/draft",
    request: {
      params: kindParam,
      body: {
        required: true,
        content: { "application/json": { schema: zodLegalDraftSave } },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ revision: z.number().int() }),
          },
        },
        description: "Saved",
      },
      400: errorResponse("EFFECTIVE_AT_IN_PAST"),
      409: errorResponse("STALE_DRAFT: saved by someone else since it loaded"),
    },
  },
  handler: async c => {
    const { kind } = c.req.valid("param");
    const user = adminUserOf(c.get("admin"));
    const result = await c.get("db").transaction(
      async tx =>
        await saveLegalDraft(c, tx, {
          input: c.req.valid("json"),
          kind,
          userId: user.id,
        }),
    );
    if ("error" in result) return throwLegalWriteError(result.error);
    await c.get("events").emit(legalDraftSavedEvent, {
      kind,
      revision: result.revision,
      updatedById: user.id,
    });

    return c.json({ revision: result.revision }, 200);
  },
});

/**
 * Announces the reviewed draft revision as a new version, with its email
 * campaign, atomically. Cache revalidation runs after commit and can never
 * undo the announcement.
 */
export const announceLegalAdminRoute = buildRoute({
  adminStaffPermission: legal.canPublish,
  route: {
    method: "post",
    description:
      "Announce the reviewed draft revision and queue its announcement email, in one transaction: a new version, or, while a version is still upcoming, that version replaced in place (`replaced`: same number, new text; members are emailed again only with `notifyMembers`). Retrying with the same requestKey returns the same version (Admin only).",
    path: "/{kind}/announce",
    request: {
      params: kindParam,
      body: {
        required: true,
        content: { "application/json": { schema: zodLegalAnnounce } },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              effectiveAt: z.string(),
              replayed: z.boolean(),
              version: z.number().int(),
            }),
          },
        },
        description: "Announced (or already announced by this request)",
      },
      400: errorResponse(
        "INCOMPLETE_TRANSLATIONS, EFFECTIVE_AT_IN_PAST or EMAIL_UNAVAILABLE",
      ),
      404: errorResponse("NO_DRAFT"),
      409: errorResponse("STALE_DRAFT"),
    },
  },
  handler: async c => {
    const { kind } = c.req.valid("param");
    const { draftRevision, notifyMembers, requestKey } = c.req.valid("json");
    const user = adminUserOf(c.get("admin"));
    const result = await c.get("db").transaction(
      async tx =>
        await announceLegalDraft(c, tx, {
          draftRevision,
          kind,
          notifyMembers,
          requestKey,
          userId: user.id,
        }),
    );
    if ("error" in result) return throwLegalWriteError(result.error);
    const { replaced, replayed, version } = result;

    if (!replayed) {
      forgetLegalSnapshot(c);
      // After commit, best effort: a failure here leaves cached pages to
      // expire on their own (never past the effective time) and never touches
      // the committed version or its campaign.
      try {
        await invalidatePageCacheTags([LEGAL_PAGE_CACHE_TAG], { mode: "hard" });
      } catch (error) {
        await c
          .get("log")
          .warn(
            `[Legal] Page cache invalidation failed after announcing ${kind} v${String(version.version)}: ${String(error)}`,
          );
      }
      await dispatchLegalRevalidation(c);
      await c.get("events").emit(legalVersionAnnouncedEvent, {
        action: version.action,
        announcedAt: version.announcedAt.toISOString(),
        effectiveAt: version.effectiveAt.toISOString(),
        kind,
        publishedById: user.id,
        replaced,
        version: version.version,
        versionId: version.id,
      });
    }

    return c.json(
      {
        effectiveAt: version.effectiveAt.toISOString(),
        replayed,
        version: version.version,
      },
      200,
    );
  },
});

/** One version with every frozen translation, to start a draft from or review. */
export const showLegalVersionAdminRoute = buildRoute({
  adminStaffPermission: legal.canView,
  route: {
    method: "get",
    description:
      "One announced version with every frozen translation and its aggregate counts (Admin only).",
    path: "/{kind}/versions/{version}",
    request: { params: versionParam },
    responses: {
      200: {
        content: { "application/json": { schema: zodAdminLegalVersionDetail } },
        description: "Version",
      },
      404: { description: "Not found" },
    },
  },
  handler: async c => {
    const { kind, version } = c.req.valid("param");
    const {
      versions: [found],
    } = await loadAdminLegalVersions(c, [kind], version);
    if (!found) throw new HTTPException(404);
    const { row, ...summary } = found;

    return c.json(
      {
        ...summary,
        defaultLanguageCode: row.defaultLanguageCode,
        translations: row.translations,
      },
      200,
    );
  },
});

/** Renders the announcement email of the draft, without sending it. */
export const previewLegalEmailAdminRoute = buildRoute({
  adminStaffPermission: legal.canEdit,
  route: {
    method: "post",
    description:
      "Render the announcement email the draft would send, in one language, without sending anything. Works without an email adapter (Admin only).",
    path: "/{kind}/draft/email-preview",
    request: {
      params: kindParam,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({ languageCode: z.string().min(1).max(20) }),
          },
        },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ html: z.string(), subject: z.string() }),
          },
        },
        description: "Rendered email",
      },
    },
  },
  handler: async c => {
    const { kind } = c.req.valid("param");
    const { languageCode } = c.req.valid("json");
    const db = c.get("db");
    const [draft, now, [latest]] = await Promise.all([
      readLegalDraft(db, kind),
      readLegalClock(db),
      db
        .select({ version: core_legal_versions.version })
        .from(core_legal_versions)
        .where(eq(core_legal_versions.kind, kind))
        .orderBy(desc(core_legal_versions.version))
        .limit(1),
    ]);
    const lastVersion = Math.max(0, latest?.version ?? 0);
    const nextVersion = lastVersion + 1;
    const picked = pickLegalTranslation(
      draft.translations,
      languageCode,
      c.get("i18n").defaultLocale,
    );
    const effectiveAt = draft.effectiveAt ? new Date(draft.effectiveAt) : now;
    const action =
      kind === "terms"
        ? lastVersion === 0
          ? "require"
          : draft.termsAction
        : "inform";
    const { default: LegalAnnouncementEmailTemplate } =
      await import("@/emails/legal-announcement");
    const built = await c.get("email").build({
      content: props =>
        createElement(LegalAnnouncementEmailTemplate, {
          ...props,
          changesUrl:
            nextVersion > 1
              ? new URL(legalComparePath(kind, nextVersion), CONFIG.web).href
              : null,
          documentUrl: new URL(legalVersionPath(kind, nextVersion), CONFIG.web)
            .href,
          effectiveAt,
          isEffective: effectiveAt.getTime() <= now.getTime(),
          kind,
          requiresAcceptance: action === "require",
          summary: picked?.translation.summary ?? "",
          title: picked?.translation.title ?? "",
          version: nextVersion,
        }),
      locale: languageCode,
      subject: ({ i18n }) =>
        createTranslator(i18n)(
          kind === "terms"
            ? "core.legal.email.subject_terms"
            : "core.legal.email.subject_privacy",
        ),
      to: "preview@example.invalid",
    });

    return c.json({ html: built.html, subject: built.subject }, 200);
  },
});

const DELIVERY_PAGE = 50;

/** Member-level delivery records of one version. */
export const listLegalDeliveriesAdminRoute = buildRoute({
  adminStaffPermission: legal.canViewRecords,
  route: {
    method: "get",
    description:
      "Member-level announcement email deliveries of one version, optionally by status, keyset-paginated by id (Admin only).",
    path: "/{kind}/versions/{version}/deliveries",
    request: {
      params: versionParam,
      query: z.object({
        status: z.enum(LEGAL_DELIVERY_STATUSES).optional(),
        cursor: z.coerce.number().int().min(0).optional(),
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              items: z.array(
                z.object({
                  id: z.number().int(),
                  user: z.object({
                    id: z.number().int(),
                    name: z.string(),
                    nameCode: z.string(),
                  }),
                  status: z.enum(LEGAL_DELIVERY_STATUSES),
                  attempts: z.number().int(),
                  skipReason: z.string().nullable(),
                  lastError: z.string().nullable(),
                  updatedAt: z.string(),
                }),
              ),
              nextCursor: z.number().int().nullable(),
            }),
          },
        },
        description: "Deliveries",
      },
      404: { description: "Not found" },
    },
  },
  handler: async c => {
    const { kind, version } = c.req.valid("param");
    const { cursor = 0, status } = c.req.valid("query");
    const versionId = await findLegalVersionId(c.get("db"), kind, version);
    if (versionId === undefined) throw new HTTPException(404);
    const rows = await c
      .get("db")
      .select({
        attempts: core_legal_email_deliveries.attempts,
        id: core_legal_email_deliveries.id,
        lastError: core_legal_email_deliveries.lastError,
        name: core_users.name,
        nameCode: core_users.nameCode,
        skipReason: core_legal_email_deliveries.skipReason,
        status: core_legal_email_deliveries.status,
        updatedAt: core_legal_email_deliveries.updatedAt,
        userId: core_legal_email_deliveries.userId,
      })
      .from(core_legal_email_deliveries)
      .innerJoin(
        core_users,
        eq(core_users.id, core_legal_email_deliveries.userId),
      )
      .where(
        and(
          eq(core_legal_email_deliveries.versionId, versionId),
          gt(core_legal_email_deliveries.id, cursor),
          status ? eq(core_legal_email_deliveries.status, status) : undefined,
        ),
      )
      .orderBy(asc(core_legal_email_deliveries.id))
      .limit(DELIVERY_PAGE + 1);
    const page = rows.slice(0, DELIVERY_PAGE);
    c.header("Cache-Control", "private, no-store");

    return c.json(
      {
        items: page.map(row => ({
          attempts: row.attempts,
          id: row.id,
          lastError: row.lastError,
          skipReason: row.skipReason,
          status: row.status,
          updatedAt: row.updatedAt.toISOString(),
          user: { id: row.userId, name: row.name, nameCode: row.nameCode },
        })),
        nextCursor:
          rows.length > DELIVERY_PAGE ? (page.at(-1)?.id ?? null) : null,
      },
      200,
    );
  },
});

/** Puts failed deliveries back in the queue and restarts the campaign. */
export const retryLegalDeliveriesAdminRoute = buildRoute({
  adminStaffPermission: legal.canRetryDeliveries,
  route: {
    method: "post",
    description:
      "Queue failed announcement deliveries of one version again (all, or the given ids) with fresh attempts, and restart the campaign (Admin only).",
    path: "/{kind}/versions/{version}/deliveries/retry",
    request: {
      params: versionParam,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              ids: z.array(z.number().int()).max(500).optional(),
            }),
          },
        },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ retried: z.number().int() }),
          },
        },
        description: "Queued again",
      },
      404: { description: "Not found" },
    },
  },
  handler: async c => {
    const { kind, version } = c.req.valid("param");
    const { ids } = c.req.valid("json");
    const versionId = await findLegalVersionId(c.get("db"), kind, version);
    if (versionId === undefined) throw new HTTPException(404);

    const retried = await c.get("db").transaction(async tx => {
      const rows = await tx
        .update(core_legal_email_deliveries)
        .set({
          attempts: 0,
          lastError: null,
          nextAttemptAt: new Date(),
          status: "queued",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(core_legal_email_deliveries.versionId, versionId),
            eq(core_legal_email_deliveries.status, "failed"),
            ids ? inArray(core_legal_email_deliveries.id, ids) : undefined,
          ),
        )
        .returning({ id: core_legal_email_deliveries.id });
      if (rows.length > 0) {
        await tx
          .update(core_legal_email_campaigns)
          .set({ completedAt: null, status: "sending" })
          .where(
            and(
              eq(core_legal_email_campaigns.versionId, versionId),
              eq(core_legal_email_campaigns.status, "done"),
            ),
          );
        await c
          .get("queue")
          .dispatch(
            legalCampaignTask,
            { versionId },
            { dedupeKey: legalCampaignDedupeKey(versionId), tx },
          );
        await writeAuditLog(
          c,
          {
            action: "legal.deliveries_retried",
            metadata: {
              count: rows.length,
              kind,
              version,
              versionId,
            },
            target: {
              id: `${kind}:${String(version)}`,
              label: `${kind} v${String(version)}`,
              type: "legal_document",
            },
          },
          tx,
        );
      }

      return rows.length;
    });

    return c.json({ retried }, 200);
  },
});

/** Member-level acceptances of one Terms version. */
export const listLegalAcceptancesAdminRoute = buildRoute({
  adminStaffPermission: legal.canViewRecords,
  route: {
    method: "get",
    description:
      "Members who accepted one Terms of Service version, with time, language and where, keyset-paginated by member id (Admin only).",
    path: "/{kind}/versions/{version}/acceptances",
    request: {
      params: versionParam,
      query: z.object({ cursor: z.coerce.number().int().min(0).optional() }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              items: z.array(
                z.object({
                  user: z.object({
                    id: z.number().int(),
                    name: z.string(),
                    nameCode: z.string(),
                  }),
                  acceptedAt: z.string(),
                  languageCode: z.string(),
                  source: z.string(),
                }),
              ),
              nextCursor: z.number().int().nullable(),
            }),
          },
        },
        description: "Acceptances",
      },
      404: { description: "Not found" },
    },
  },
  handler: async c => {
    const { kind, version } = c.req.valid("param");
    const { cursor = 0 } = c.req.valid("query");
    const versionId = await findLegalVersionId(c.get("db"), kind, version);
    if (versionId === undefined) throw new HTTPException(404);
    const rows = await c
      .get("db")
      .select({
        acceptedAt: core_legal_acceptances.acceptedAt,
        languageCode: core_legal_acceptances.languageCode,
        name: core_users.name,
        nameCode: core_users.nameCode,
        source: core_legal_acceptances.source,
        userId: core_legal_acceptances.userId,
      })
      .from(core_legal_acceptances)
      .innerJoin(core_users, eq(core_users.id, core_legal_acceptances.userId))
      .where(
        and(
          eq(core_legal_acceptances.versionId, versionId),
          gt(core_legal_acceptances.userId, cursor),
        ),
      )
      .orderBy(asc(core_legal_acceptances.userId))
      .limit(DELIVERY_PAGE + 1);
    const page = rows.slice(0, DELIVERY_PAGE);
    c.header("Cache-Control", "private, no-store");

    return c.json(
      {
        items: page.map(row => ({
          acceptedAt: row.acceptedAt.toISOString(),
          languageCode: row.languageCode,
          source: row.source,
          user: { id: row.userId, name: row.name, nameCode: row.nameCode },
        })),
        nextCursor:
          rows.length > DELIVERY_PAGE ? (page.at(-1)?.userId ?? null) : null,
      },
      200,
    );
  },
});
