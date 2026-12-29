import type { Context } from "hono";

import { and, eq, gt } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import {
  core_legal_documents,
  core_legal_drafts,
  core_legal_email_campaigns,
  core_legal_email_deliveries,
  core_legal_versions,
} from "@/database/legal";
import {
  legalCampaignDedupeKey,
  legalCampaignTask,
} from "@/modules/legal/tasks/campaign.task";

import type {
  LegalDocumentKind,
  LegalDraftIssue,
  LegalDraftSave,
  LegalTermsAction,
  LegalTranslation,
} from "./legal";

import { writeAuditLog } from "./audit/write";
import { LEGAL_ERROR_CODES, legalDraftIssues } from "./legal";
import { readLegalCampaignBoundary } from "./legal-campaign.server";
import { refreshPrivacyPolicyUpdated } from "./legal-notification.server";
import { lockLegalDocument } from "./legal.server";

type Database = Omit<Context["var"]["db"], "$client">;

/** A document's draft as stored; revision `0` means nothing was saved yet. */
export interface StoredLegalDraft {
  announcedVersion: null | number;
  effectiveAt: null | string;
  revision: number;
  sourceVersion: null | number;
  termsAction: LegalTermsAction;
  translations: LegalTranslation[];
  updatedAt: null | string;
  updatedById: null | number;
}

const EMPTY_DRAFT: StoredLegalDraft = {
  announcedVersion: null,
  effectiveAt: null,
  revision: 0,
  sourceVersion: null,
  termsAction: "inform",
  translations: [],
  updatedAt: null,
  updatedById: null,
};

/** The draft of `kind`, straight from Postgres. Server-only. */
export const readLegalDraft = async (
  db: Database,
  kind: LegalDocumentKind,
  { lock = false }: { lock?: boolean } = {},
): Promise<StoredLegalDraft> => {
  const query = db
    .select()
    .from(core_legal_drafts)
    .where(eq(core_legal_drafts.kind, kind))
    .limit(1);
  const [row] = lock ? await query.for("update") : await query;
  if (!row) return EMPTY_DRAFT;

  return {
    announcedVersion: row.announcedVersion,
    effectiveAt: row.effectiveAt?.toISOString() ?? null,
    revision: row.revision,
    sourceVersion: row.sourceVersion,
    termsAction: row.termsAction,
    translations: row.translations,
    updatedAt: row.updatedAt.toISOString(),
    updatedById: row.updatedById,
  };
};

/** A typed refusal of a legal document write. */
export type LegalWriteError =
  | { code: typeof LEGAL_ERROR_CODES.backdated; now: string }
  | { code: typeof LEGAL_ERROR_CODES.emailUnavailable }
  | { code: typeof LEGAL_ERROR_CODES.incomplete; issues: LegalDraftIssue[] }
  | { code: typeof LEGAL_ERROR_CODES.noDraft }
  | { code: typeof LEGAL_ERROR_CODES.staleDraft; revision: number };

/** Throws the HTTP answer of a refused legal document write. */
export const throwLegalWriteError = (error: LegalWriteError): never => {
  const status =
    error.code === LEGAL_ERROR_CODES.staleDraft
      ? 409
      : error.code === LEGAL_ERROR_CODES.noDraft
        ? 404
        : 400;

  throw new HTTPException(status, {
    res: Response.json(error, { status }),
  });
};

/** Keeps the last entry per language, in first-seen order. */
const uniqueLanguages = (translations: readonly LegalTranslation[]) => {
  const byLanguage = new Map<string, LegalTranslation>();
  for (const translation of translations) {
    byLanguage.set(translation.languageCode, translation);
  }

  return [...byLanguage.values()];
};

/**
 * Saves a draft against the revision the form was loaded at; a stale
 * revision is refused. Serialised with announcements on the document's
 * control row. A future effective time is checked against the database
 * clock now and again at announcement. Server-only.
 */
export const saveLegalDraft = async (
  c: Context,
  tx: Database,
  {
    input,
    kind,
    userId,
  }: { input: LegalDraftSave; kind: LegalDocumentKind; userId: number },
): Promise<{ error: LegalWriteError } | { revision: number }> => {
  const { now } = await lockLegalDocument(tx, kind);
  const before = await readLegalDraft(tx, kind, { lock: true });
  if (before.revision !== input.revision) {
    return {
      error: { code: LEGAL_ERROR_CODES.staleDraft, revision: before.revision },
    };
  }
  const effectiveAt = input.effectiveAt ? new Date(input.effectiveAt) : null;
  if (effectiveAt && effectiveAt.getTime() < now.getTime()) {
    return {
      error: { code: LEGAL_ERROR_CODES.backdated, now: now.toISOString() },
    };
  }

  const revision = before.revision + 1;
  const values = {
    announcedVersion: null,
    effectiveAt,
    revision,
    sourceVersion: input.sourceVersion,
    termsAction: kind === "terms" ? input.termsAction : ("inform" as const),
    translations: uniqueLanguages(input.translations),
    updatedAt: now,
    updatedById: userId,
  };
  await tx
    .insert(core_legal_drafts)
    .values({ kind, ...values })
    .onConflictDoUpdate({ set: values, target: core_legal_drafts.kind });

  await writeAuditLog(
    c,
    {
      action: "legal.draft_saved",
      // Bodies stay out of the audit log: it records which languages and
      // settings changed, not the text.
      metadata: {
        effectiveAt: effectiveAt?.toISOString() ?? null,
        kind,
        languages: values.translations.map(t => t.languageCode),
        revision,
        sourceVersion: input.sourceVersion,
        termsAction: values.termsAction,
      },
      target: { id: kind, label: kind, type: "legal_document" },
    },
    tx,
  );

  return { revision };
};

/** A version row as the announce flow returns it. */
export type LegalVersionRow = typeof core_legal_versions.$inferSelect;

/**
 * Announces the draft of `kind` as a new immutable version, in the caller's
 * transaction. In order, after locking the document's control row:
 *
 * 1. A version with the same `requestKey`, or one already announced from
 *    this draft revision, is returned as is (`replayed`), so a retried
 *    request never creates a second release.
 * 2. The draft revision must be the one staff reviewed, a transactional
 *    email adapter must be configured when members will be emailed, the
 *    effective time must not be in the past by the database clock and the
 *    translations must be complete.
 * 3. When a version is still upcoming, it is replaced in place (`replaced`):
 *    it keeps its number and takes the draft's text, date and action. With
 *    `notifyMembers` its campaign starts over: members get the new
 *    announcement, and a new Privacy Policy notification replaces the old
 *    one. Without it the change is silent, the running campaign is kept and
 *    notifications already sent take the new effective date.
 *    Otherwise the next version number is allocated and a campaign written.
 *    The snapshot is written with the frozen default language, and an audit
 *    entry is recorded.
 *
 * Any failure throws or returns before commit, so either everything is
 * written or nothing is. The first Terms version always requires
 * acceptance. Server-only.
 */
export const announceLegalDraft = async (
  c: Context,
  tx: Database,
  {
    draftRevision,
    kind,
    notifyMembers = false,
    requestKey,
    userId,
  }: {
    draftRevision: number;
    kind: LegalDocumentKind;
    /** Replacing only: email every member again. A new version always is. */
    notifyMembers?: boolean;
    requestKey: string;
    userId: number;
  },
): Promise<
  | { error: LegalWriteError }
  | { replaced: boolean; replayed: boolean; version: LegalVersionRow }
> => {
  const { lastVersion, now } = await lockLegalDocument(tx, kind);

  const [byKey] = await tx
    .select()
    .from(core_legal_versions)
    .where(eq(core_legal_versions.requestKey, requestKey))
    .limit(1);
  if (byKey) return { replaced: false, replayed: true, version: byKey };

  const draft = await readLegalDraft(tx, kind, { lock: true });
  if (draft.revision === 0)
    return { error: { code: LEGAL_ERROR_CODES.noDraft } };
  if (draft.revision !== draftRevision) {
    return {
      error: { code: LEGAL_ERROR_CODES.staleDraft, revision: draft.revision },
    };
  }
  if (draft.announcedVersion !== null) {
    const [already] = await tx
      .select()
      .from(core_legal_versions)
      .where(
        and(
          eq(core_legal_versions.kind, kind),
          eq(core_legal_versions.version, draft.announcedVersion),
        ),
      )
      .limit(1);
    if (already) return { replaced: false, replayed: true, version: already };
  }

  const [upcoming] = await tx
    .select({
      id: core_legal_versions.id,
      version: core_legal_versions.version,
    })
    .from(core_legal_versions)
    .where(
      and(
        eq(core_legal_versions.kind, kind),
        gt(core_legal_versions.effectiveAt, now),
      ),
    )
    .limit(1);
  // Replacing silently keeps the campaign that is already running or done.
  const emailMembers = !upcoming || notifyMembers;
  if (emailMembers && !c.get("core").email?.adapter) {
    return { error: { code: LEGAL_ERROR_CODES.emailUnavailable } };
  }

  const effectiveAt = draft.effectiveAt ? new Date(draft.effectiveAt) : now;
  if (effectiveAt.getTime() < now.getTime()) {
    return {
      error: { code: LEGAL_ERROR_CODES.backdated, now: now.toISOString() },
    };
  }

  const defaultLanguageCode = c.get("i18n").defaultLocale;
  const translations = uniqueLanguages(draft.translations).map(t =>
    kind === "terms" ? t : { ...t, acceptanceLabel: "" },
  );
  const issues = legalDraftIssues(translations, { defaultLanguageCode, kind });
  if (issues.length > 0) {
    return { error: { code: LEGAL_ERROR_CODES.incomplete, issues } };
  }

  const version = upcoming?.version ?? lastVersion + 1;
  const action: LegalTermsAction =
    kind === "privacy"
      ? "inform"
      : version === 1
        ? "require"
        : draft.termsAction;
  const snapshot = {
    action,
    announcedAt: now,
    defaultLanguageCode,
    draftRevision,
    effectiveAt,
    publishedById: userId,
    requestKey,
    translations,
  };
  let created: LegalVersionRow | undefined;
  if (upcoming) {
    // Not in effect yet, so nobody is bound by it: replace it in place.
    if (emailMembers) {
      await tx
        .delete(core_legal_email_deliveries)
        .where(eq(core_legal_email_deliveries.versionId, upcoming.id));
      await tx
        .delete(core_legal_email_campaigns)
        .where(eq(core_legal_email_campaigns.versionId, upcoming.id));
    }
    [created] = await tx
      .update(core_legal_versions)
      .set(snapshot)
      .where(eq(core_legal_versions.id, upcoming.id))
      .returning();
  } else {
    [created] = await tx
      .insert(core_legal_versions)
      .values({ ...snapshot, kind, version })
      .returning();
  }
  if (!created) throw new Error("The legal version was not written.");
  if (kind === "privacy" && upcoming && !emailMembers) {
    await refreshPrivacyPolicyUpdated(tx, created);
  }

  await tx
    .update(core_legal_documents)
    .set({ lastVersion: Math.max(lastVersion, version), updatedAt: now })
    .where(eq(core_legal_documents.kind, kind));
  await tx
    .update(core_legal_drafts)
    .set({ announcedVersion: version })
    .where(eq(core_legal_drafts.kind, kind));

  if (emailMembers) {
    await tx.insert(core_legal_email_campaigns).values({
      boundaryUserId: await readLegalCampaignBoundary(tx),
      versionId: created.id,
    });
    // Durable delivery source: the task row commits with the version or not
    // at all. A failing enqueue throws and rolls the announcement back.
    await c
      .get("queue")
      .dispatch(
        legalCampaignTask,
        { versionId: created.id },
        { dedupeKey: legalCampaignDedupeKey(created.id), tx },
      );
  }

  await writeAuditLog(
    c,
    {
      action: "legal.version_announced",
      metadata: {
        action,
        announcedAt: now.toISOString(),
        effectiveAt: effectiveAt.toISOString(),
        kind,
        languages: translations.map(t => t.languageCode),
        emailed: emailMembers,
        replaced: upcoming !== undefined,
        version,
        versionId: created.id,
      },
      target: {
        id: `${kind}:${String(version)}`,
        label: `${kind} v${String(version)}`,
        type: "legal_document",
      },
    },
    tx,
  );

  return {
    replaced: upcoming !== undefined,
    replayed: false,
    version: created,
  };
};
