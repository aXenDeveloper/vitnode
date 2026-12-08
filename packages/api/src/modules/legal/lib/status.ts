import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { and, eq } from "drizzle-orm";

import { core_legal_notice_dismissals } from "@/database/legal";
import { resolveTermsStanding } from "@/lib/legal";
import {
  loadLegalSnapshot,
  readAcceptedTermsVersions,
} from "@/lib/legal.server";

import { zodTermsStanding } from "./schema";

/** A member's legal state, as the session carries it. Private: never cached. */
export const zodMemberLegalStatus = z.object({
  terms: zodTermsStanding,
  /** The Privacy Policy version to tell the member about, or `null`. */
  privacyNotice: z
    .object({
      effectiveAt: z.string(),
      isEffective: z.boolean(),
      version: z.number().int(),
    })
    .nullable(),
});

export type MemberLegalStatus = z.output<typeof zodMemberLegalStatus>;

/**
 * A member's Terms standing and the Privacy Policy notice to show, from an
 * authoritative read. The notice targets the newest announced Privacy
 * Policy version that was announced after the member joined and that they
 * have not dismissed. Server-only.
 */
export const loadMemberLegalStatus = async (
  c: Context,
  user: { createdAt: Date | string; id: number },
): Promise<MemberLegalStatus> => {
  const snapshot = await loadLegalSnapshot(c);
  const db = c.get("db");
  const terms = snapshot.terms.effective
    ? resolveTermsStanding(
        snapshot.terms,
        await readAcceptedTermsVersions(db, user.id),
      )
    : ({ status: "inactive" } as const);

  const joinedAt = new Date(user.createdAt).getTime();
  const newestPrivacy = snapshot.privacy.upcoming ?? snapshot.privacy.effective;
  let privacyNotice: MemberLegalStatus["privacyNotice"] = null;
  if (newestPrivacy && newestPrivacy.announcedAt.getTime() > joinedAt) {
    const [dismissed] = await db
      .select({ versionId: core_legal_notice_dismissals.versionId })
      .from(core_legal_notice_dismissals)
      .where(
        and(
          eq(core_legal_notice_dismissals.userId, user.id),
          eq(core_legal_notice_dismissals.versionId, newestPrivacy.id),
        ),
      )
      .limit(1);
    if (!dismissed) {
      privacyNotice = {
        effectiveAt: newestPrivacy.effectiveAt.toISOString(),
        isEffective:
          newestPrivacy.effectiveAt.getTime() <= snapshot.now.getTime(),
        version: newestPrivacy.version,
      };
    }
  }

  return { privacyNotice, terms };
};
