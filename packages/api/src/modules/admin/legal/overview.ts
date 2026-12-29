import type { z } from "@hono/zod-openapi";
import type { Context } from "hono";

import { and, count, desc, eq, getColumns, inArray } from "drizzle-orm";

import type { LegalDocumentKind } from "@/lib/legal";

import {
  core_legal_acceptances,
  core_legal_email_campaigns,
  core_legal_email_deliveries,
  core_legal_versions,
} from "@/database/legal";
import { core_users } from "@/database/users";
import { LEGAL_DOCUMENT_KINDS } from "@/lib/legal";
import { emptyLegalDeliveryCounts } from "@/lib/legal-campaign.server";
import { readLegalDraft } from "@/lib/legal-publish.server";
import {
  legalSnapshotOf,
  legalVersionSummaryOf,
  readLegalClock,
} from "@/lib/legal.server";

import type {
  zodAdminLegalOverview,
  zodAdminLegalVersion,
} from "./legal.schema";

type AdminLegalVersion = z.output<typeof zodAdminLegalVersion>;

type Database = Omit<Context["var"]["db"], "$client">;

export const findLegalVersionId = async (
  db: Database,
  kind: LegalDocumentKind,
  version: number,
) => {
  const [row] = await db
    .select({ id: core_legal_versions.id })
    .from(core_legal_versions)
    .where(
      and(
        eq(core_legal_versions.kind, kind),
        eq(core_legal_versions.version, version),
      ),
    )
    .limit(1);
  return row?.id;
};

const readNames = async (db: Database, ids: (null | number)[]) => {
  const unique = [...new Set(ids.filter((id): id is number => id !== null))];
  if (unique.length === 0) return new Map<number, string>();
  const rows = await db
    .select({ id: core_users.id, name: core_users.name })
    .from(core_users)
    .where(inArray(core_users.id, unique));

  return new Map(rows.map(row => [row.id, row.name]));
};

/**
 * Every version with its email campaign, delivery counts per status and
 * acceptance count, in the default language. Aggregate counts only: member
 * level records have their own routes and permission. Server-only.
 */
export const loadAdminLegalVersions = async (
  c: Context,
  kinds: readonly LegalDocumentKind[] = LEGAL_DOCUMENT_KINDS,
  version?: number,
) => {
  const db = c.get("db");
  const [history, now] = await Promise.all([
    db
      .select({
        ...getColumns(core_legal_versions),
        publisher: core_users.name,
        campaignStatus: core_legal_email_campaigns.status,
        completedAt: core_legal_email_campaigns.completedAt,
      })
      .from(core_legal_versions)
      .leftJoin(
        core_users,
        eq(core_users.id, core_legal_versions.publishedById),
      )
      .leftJoin(
        core_legal_email_campaigns,
        eq(core_legal_email_campaigns.versionId, core_legal_versions.id),
      )
      .where(inArray(core_legal_versions.kind, [...kinds]))
      .orderBy(desc(core_legal_versions.version)),
    readLegalClock(db),
  ]);
  // Status depends on the full history. Counts only need the requested versions.
  const snapshot = legalSnapshotOf(history, now);
  const rows =
    version === undefined
      ? history
      : history.filter(row => row.version === version);
  if (!rows.length) return { now, snapshot, versions: [] };
  const ids = rows.map(row => row.id);
  const [deliveries, acceptances] = await Promise.all([
    db
      .select({
        status: core_legal_email_deliveries.status,
        value: count(),
        versionId: core_legal_email_deliveries.versionId,
      })
      .from(core_legal_email_deliveries)
      .where(inArray(core_legal_email_deliveries.versionId, ids))
      .groupBy(
        core_legal_email_deliveries.versionId,
        core_legal_email_deliveries.status,
      ),
    db
      .select({
        value: count(),
        versionId: core_legal_acceptances.versionId,
      })
      .from(core_legal_acceptances)
      .where(inArray(core_legal_acceptances.versionId, ids))
      .groupBy(core_legal_acceptances.versionId),
  ]);
  const defaultLanguage = c.get("i18n").defaultLocale;

  const byVersion = Map.groupBy(deliveries, delivery => delivery.versionId);
  const acceptedById = new Map(
    acceptances.map(entry => [entry.versionId, entry.value] as const),
  );

  const versions = rows.map((row): AdminLegalVersion & { row: typeof row } => {
    const counts = emptyLegalDeliveryCounts();
    for (const entry of byVersion.get(row.id) ?? []) {
      counts[entry.status] = entry.value;
    }

    return {
      ...legalVersionSummaryOf(row, snapshot[row.kind], now, defaultLanguage),
      acceptances: acceptedById.get(row.id) ?? 0,
      campaign: row.campaignStatus
        ? {
            completedAt: row.completedAt?.toISOString() ?? null,
            status: row.campaignStatus,
          }
        : null,
      deliveries: counts,
      publishedBy:
        row.publishedById === null
          ? null
          : {
              id: row.publishedById,
              name: row.publisher ?? "",
            },
      row,
    };
  });

  return { now, snapshot, versions };
};

/** AdminCP → System → Legal documents. Server-only. */
export const loadAdminLegalOverview = async (
  c: Context,
): Promise<z.output<typeof zodAdminLegalOverview>> => {
  const db = c.get("db");
  const [{ now, versions }, drafts] = await Promise.all([
    loadAdminLegalVersions(c),
    Promise.all(
      LEGAL_DOCUMENT_KINDS.map(async kind => readLegalDraft(db, kind)),
    ),
  ]);
  const names = await readNames(
    db,
    drafts.map(draft => draft.updatedById),
  );
  const byKind = Map.groupBy(
    versions.map(({ row: _row, ...version }) => version),
    version => version.kind,
  );
  return {
    defaultLanguageCode: c.get("i18n").defaultLocale,
    documents: LEGAL_DOCUMENT_KINDS.map((kind, index) => {
      const draft = drafts[index];
      const ofKind = byKind.get(kind) ?? [];

      return {
        draft: {
          announcedVersion: draft.announcedVersion,
          effectiveAt: draft.effectiveAt,
          languages: draft.translations.map(t => t.languageCode),
          revision: draft.revision,
          sourceVersion: draft.sourceVersion,
          termsAction: draft.termsAction,
          updatedAt: draft.updatedAt,
          updatedBy:
            draft.updatedById === null
              ? null
              : {
                  id: draft.updatedById,
                  name: names.get(draft.updatedById) ?? "",
                },
        },
        effective: ofKind.find(v => v.status === "effective") ?? null,
        kind,
        upcoming: ofKind.find(v => v.status === "upcoming") ?? null,
        versions: ofKind,
      };
    }),
    emailConfigured: Boolean(c.get("core").email?.adapter),
    serverNow: now.toISOString(),
  };
};
