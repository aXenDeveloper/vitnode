import type { Context } from "hono";

import { eq } from "drizzle-orm";

import {
  core_legal_acceptances,
  core_legal_email_deliveries,
  core_legal_notice_dismissals,
  core_legal_versions,
} from "@/database/legal";

type Database = Omit<Context["var"]["db"], "$client">;

/**
 * A member's legal records for the personal-data export: Terms acceptances
 * (version, time, language, where), Privacy Policy notice dismissals and
 * the announcement emails sent to them. No addresses or provider payloads
 * are stored, so none are exported. Server-only.
 */
export const exportLegalRecords = async (db: Database, userId: number) => {
  const [acceptances, dismissals, deliveries] = await Promise.all([
    db
      .select({
        acceptedAt: core_legal_acceptances.acceptedAt,
        kind: core_legal_versions.kind,
        languageCode: core_legal_acceptances.languageCode,
        source: core_legal_acceptances.source,
        version: core_legal_versions.version,
      })
      .from(core_legal_acceptances)
      .innerJoin(
        core_legal_versions,
        eq(core_legal_versions.id, core_legal_acceptances.versionId),
      )
      .where(eq(core_legal_acceptances.userId, userId)),
    db
      .select({
        dismissedAt: core_legal_notice_dismissals.dismissedAt,
        kind: core_legal_versions.kind,
        version: core_legal_versions.version,
      })
      .from(core_legal_notice_dismissals)
      .innerJoin(
        core_legal_versions,
        eq(core_legal_versions.id, core_legal_notice_dismissals.versionId),
      )
      .where(eq(core_legal_notice_dismissals.userId, userId)),
    db
      .select({
        kind: core_legal_versions.kind,
        status: core_legal_email_deliveries.status,
        updatedAt: core_legal_email_deliveries.updatedAt,
        version: core_legal_versions.version,
      })
      .from(core_legal_email_deliveries)
      .innerJoin(
        core_legal_versions,
        eq(core_legal_versions.id, core_legal_email_deliveries.versionId),
      )
      .where(eq(core_legal_email_deliveries.userId, userId)),
  ]);

  return {
    legalAcceptances: acceptances.map(row => ({
      ...row,
      acceptedAt: row.acceptedAt.toISOString(),
    })),
    legalNoticeDismissals: dismissals.map(row => ({
      ...row,
      dismissedAt: row.dismissedAt.toISOString(),
    })),
    legalEmails: deliveries.map(row => ({
      ...row,
      updatedAt: row.updatedAt.toISOString(),
    })),
  };
};
