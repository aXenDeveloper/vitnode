import type { z } from "@hono/zod-openapi";
import type { Context } from "hono";

import { count, desc, inArray } from "drizzle-orm";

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
) => {
  const db = c.get("db");
  const [rows, now] = await Promise.all([
    db
      .select()
      .from(core_legal_versions)
      .where(inArray(core_legal_versions.kind, [...kinds]))
      .orderBy(desc(core_legal_versions.version)),
    readLegalClock(db),
  ]);
  const snapshot = legalSnapshotOf(rows, now);
  const ids = rows.map(row => row.id);
  const [campaigns, deliveries, acceptances, names] = await Promise.all([
    ids.length === 0
      ? []
      : db
          .select()
          .from(core_legal_email_campaigns)
          .where(inArray(core_legal_email_campaigns.versionId, ids)),
    ids.length === 0
      ? []
      : db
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
    ids.length === 0
      ? []
      : db
          .select({
            value: count(),
            versionId: core_legal_acceptances.versionId,
          })
          .from(core_legal_acceptances)
          .where(inArray(core_legal_acceptances.versionId, ids))
          .groupBy(core_legal_acceptances.versionId),
    readNames(
      db,
      rows.map(row => row.publishedById),
    ),
  ]);
  const defaultLanguage = c.get("i18n").defaultLocale;

  const versions = rows.map((row): AdminLegalVersion & { row: typeof row } => {
    const counts = emptyLegalDeliveryCounts();
    for (const entry of deliveries) {
      if (entry.versionId === row.id) {
        counts[entry.status] = entry.value;
      }
    }
    const campaign = campaigns.find(entry => entry.versionId === row.id);

    return {
      ...legalVersionSummaryOf(row, snapshot[row.kind], now, defaultLanguage),
      acceptances:
        acceptances.find(entry => entry.versionId === row.id)?.value ?? 0,
      campaign: campaign
        ? {
            completedAt: campaign.completedAt?.toISOString() ?? null,
            status: campaign.status,
          }
        : null,
      deliveries: counts,
      publishedBy:
        row.publishedById === null
          ? null
          : {
              id: row.publishedById,
              name: names.get(row.publishedById) ?? "",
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
  const { now, snapshot, versions } = await loadAdminLegalVersions(c);
  const drafts = await Promise.all(
    LEGAL_DOCUMENT_KINDS.map(async kind => await readLegalDraft(db, kind)),
  );
  const names = await readNames(
    db,
    drafts.map(draft => draft.updatedById),
  );
  const strip = ({ row: _row, ...version }: (typeof versions)[number]) =>
    version;

  return {
    defaultLanguageCode: c.get("i18n").defaultLocale,
    documents: LEGAL_DOCUMENT_KINDS.map((kind, index) => {
      const draft = drafts[index];
      const ofKind = versions.filter(version => version.kind === kind);
      const effective = snapshot[kind].effective;
      const upcoming = snapshot[kind].upcoming;

      const stripped = (version: number | undefined) => {
        const row = ofKind.find(v => v.version === version);

        return row ? strip(row) : null;
      };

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
        effective: stripped(effective?.version),
        kind,
        upcoming: stripped(upcoming?.version),
        versions: ofKind.map(strip),
      };
    }),
    emailConfigured: Boolean(c.get("core").email?.adapter),
    serverNow: now.toISOString(),
  };
};
