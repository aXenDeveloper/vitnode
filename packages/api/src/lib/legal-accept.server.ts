import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import {
  core_legal_acceptances,
  core_legal_notice_dismissals,
  core_legal_versions,
} from "@/database/legal";

import {
  LEGAL_ERROR_CODES,
  pickLegalTranslation,
  resolveLegalDocumentState,
} from "./legal";
import { lockLegalDocument, readLegalVersionMeta } from "./legal.server";

type Database = Omit<Context["var"]["db"], "$client">;

/** Where a Terms acceptance was given. */
export type TermsAcceptanceSource = "prompt" | "sign_up";

/** What one accepted submission wrote (or found already written). */
export interface TermsAcceptanceResult {
  /** `false` when the member had already accepted this version: nothing changed. */
  created: boolean;
  languageCode: string;
  version: number;
  versionId: number;
}

/** A submission for a version that is no longer (or not yet) the effective one. */
export class TermsVersionSupersededError extends Error {
  constructor(effectiveVersion: null | number) {
    super("The Terms of Service version is no longer the effective one.");
    this.effectiveVersion = effectiveVersion;
  }

  readonly effectiveVersion: null | number;
}

/**
 * Records a member's acceptance of the exact Terms `version` they were
 * shown, in the caller's transaction.
 *
 * Serialised with announcements on the Terms control row: the database clock
 * and the effective version are read after the lock, never from a cache, so
 * a submission that raced with an activation is refused with
 * {@link TermsVersionSupersededError} rather than recorded against text the
 * member did not see. The language is resolved server-side to one the
 * version was published in. A retry of the same version is idempotent and
 * keeps the original time and language. Server-only.
 *
 * @throws {TermsVersionSupersededError} when `version` is not the effective one.
 */
export const acceptTermsVersion = async (
  tx: Database,
  {
    languageCode,
    source,
    userId,
    version,
  }: {
    languageCode: string;
    source: TermsAcceptanceSource;
    userId: number;
    version: number;
  },
): Promise<TermsAcceptanceResult> => {
  const { now } = await lockLegalDocument(tx, "terms");
  const state = resolveLegalDocumentState(
    await readLegalVersionMeta(tx, ["terms"]),
    now,
  );
  const effective = state.effective;
  if (effective?.version !== version) {
    throw new TermsVersionSupersededError(effective?.version ?? null);
  }

  const [row] = await tx
    .select({ translations: core_legal_versions.translations })
    .from(core_legal_versions)
    .where(eq(core_legal_versions.id, effective.id))
    .limit(1);
  const picked = pickLegalTranslation(
    row?.translations ?? [],
    languageCode,
    effective.defaultLanguageCode,
  );
  const resolvedLanguage =
    picked?.translation.languageCode ?? effective.defaultLanguageCode;

  const inserted = await tx
    .insert(core_legal_acceptances)
    .values({
      languageCode: resolvedLanguage,
      source,
      userId,
      versionId: effective.id,
    })
    .onConflictDoNothing()
    .returning({ languageCode: core_legal_acceptances.languageCode });

  return {
    created: inserted.length > 0,
    languageCode: resolvedLanguage,
    version,
    versionId: effective.id,
  };
};

/** Throws the typed `409` of a superseded Terms submission. */
export const throwTermsSuperseded = (
  error: TermsVersionSupersededError,
): never => {
  throw new HTTPException(409, {
    res: Response.json(
      {
        code: LEGAL_ERROR_CODES.termsVersionSuperseded,
        effectiveVersion: error.effectiveVersion,
      },
      { status: 409, headers: { "Cache-Control": "no-store" } },
    ),
  });
};

/**
 * Dismisses the notice of one Privacy Policy version for a member. Writes a
 * dismissal record only - never an acceptance. Idempotent. Returns the
 * version, or `null` when no announced Privacy Policy version has that
 * number. Server-only.
 */
export const dismissPrivacyNotice = async (
  db: Database,
  { userId, version }: { userId: number; version: number },
): Promise<null | { created: boolean; versionId: number }> => {
  const versions = await readLegalVersionMeta(db, ["privacy"]);
  const target = versions.find(row => row.version === version);
  if (!target) return null;
  const inserted = await db
    .insert(core_legal_notice_dismissals)
    .values({ userId, versionId: target.id })
    .onConflictDoNothing()
    .returning({ versionId: core_legal_notice_dismissals.versionId });

  return { created: inserted.length > 0, versionId: target.id };
};
