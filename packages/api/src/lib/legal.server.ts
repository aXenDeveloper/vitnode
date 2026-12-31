import type { Context } from "hono";

import { and, desc, eq, inArray, sql } from "drizzle-orm";

import {
  core_legal_acceptances,
  core_legal_documents,
  core_legal_versions,
} from "@/database/legal";

import type {
  LegalDocumentKind,
  LegalDocumentState,
  LegalTermsAction,
  LegalTranslation,
  LegalVersionSummary,
  TermsStanding,
} from "./legal";

import {
  LEGAL_DOCUMENT_KINDS,
  legalVersionStatus,
  pickLegalTranslation,
  resolveLegalDocumentState,
  resolveTermsStanding,
} from "./legal";

type Database = Omit<Context["var"]["db"], "$client">;

/** A version row without its translations: what status resolution needs. */
export interface LegalVersionMeta {
  action: LegalTermsAction;
  announcedAt: Date;
  defaultLanguageCode: string;
  effectiveAt: Date;
  id: number;
  kind: LegalDocumentKind;
  version: number;
}

const META_COLUMNS = {
  action: core_legal_versions.action,
  announcedAt: core_legal_versions.announcedAt,
  defaultLanguageCode: core_legal_versions.defaultLanguageCode,
  effectiveAt: core_legal_versions.effectiveAt,
  id: core_legal_versions.id,
  kind: core_legal_versions.kind,
  version: core_legal_versions.version,
};

/**
 * Reads the database clock. Every activation and validation decision uses
 * this clock, never the API server's, so instances with skewed clocks agree.
 */
export const readLegalClock = async (db: Database): Promise<Date> => {
  const [row] = await db
    .select({ now: sql<Date | string>`now()` })
    .from(core_legal_documents)
    .limit(1);
  const value = row?.now;
  if (value instanceof Date) return value;
  if (typeof value === "string") return new Date(value);

  // No control rows yet (a database migrated without the seed): fall back to
  // a plain clock read.
  return new Date();
};

/**
 * Locks a document's control row (`SELECT ... FOR UPDATE`) and reads the
 * database clock after the lock is held. Creates the row when it is missing.
 * Every write ordered against publication goes through this.
 */
export const lockLegalDocument = async (
  tx: Database,
  kind: LegalDocumentKind,
): Promise<{ lastVersion: number; now: Date }> => {
  await tx
    .insert(core_legal_documents)
    .values({ kind })
    .onConflictDoNothing({ target: core_legal_documents.kind });
  const [row] = await tx
    .select({
      lastVersion: core_legal_documents.lastVersion,
      // Not `now()`: that is when the transaction started, before any wait.
      now: sql<Date | string>`clock_timestamp()`,
    })
    .from(core_legal_documents)
    .where(eq(core_legal_documents.kind, kind))
    .limit(1)
    .for("update");
  const now = row?.now;

  return {
    lastVersion: row?.lastVersion ?? 0,
    now: now instanceof Date ? now : new Date(now ?? Date.now()),
  };
};

/** Every announced version of the given kinds (no translations), newest first. */
export const readLegalVersionMeta = async (
  db: Database,
  kinds: readonly LegalDocumentKind[] = LEGAL_DOCUMENT_KINDS,
): Promise<LegalVersionMeta[]> =>
  await db
    .select(META_COLUMNS)
    .from(core_legal_versions)
    .where(inArray(core_legal_versions.kind, [...kinds]))
    .orderBy(desc(core_legal_versions.version));

/** The state of both documents at one clock reading. */
export interface LegalSnapshot {
  now: Date;
  privacy: LegalDocumentState<LegalVersionMeta>;
  terms: LegalDocumentState<LegalVersionMeta>;
  versions: LegalVersionMeta[];
}

/** Resolves both documents from metadata rows at `now`. Pure. */
export const legalSnapshotOf = (
  versions: LegalVersionMeta[],
  now: Date,
): LegalSnapshot => ({
  now,
  privacy: resolveLegalDocumentState(
    versions.filter(version => version.kind === "privacy"),
    now,
  ),
  terms: resolveLegalDocumentState(
    versions.filter(version => version.kind === "terms"),
    now,
  ),
  versions,
});

const perRequest = new WeakMap<Context, Promise<LegalSnapshot>>();

/**
 * Both documents' state, read from Postgres with the database clock: never
 * from a cache, so an upcoming version activates the moment its time passes
 * even when no job or revalidation has run. Memoized per request.
 * Server-only.
 */
export const loadLegalSnapshot = async (c: Context): Promise<LegalSnapshot> => {
  const remembered = perRequest.get(c);
  if (remembered) return await remembered;
  const db = c.get("db");
  const loading = Promise.all([
    readLegalVersionMeta(db),
    readLegalClock(db),
  ]).then(([versions, now]) => legalSnapshotOf(versions, now));
  perRequest.set(c, loading);
  loading.catch(() => perRequest.delete(c));

  return await loading;
};

/**
 * Seeds this request's legal snapshot, so the Terms guard and every other
 * legal read in the request use it instead of Postgres. Meant for route
 * tests whose `db` is a fake: with {@link emptyLegalSnapshot} no Terms
 * version is effective and every Terms check passes. Server-only.
 *
 * @example
 * ```ts
 * app.use("*", async (c, next) => {
 *   c.set("db", fakeDb);
 *   rememberLegalSnapshot(c, emptyLegalSnapshot());
 *   await next();
 * });
 * ```
 */
export const rememberLegalSnapshot = (c: Context, snapshot: LegalSnapshot) => {
  perRequest.set(c, Promise.resolve(snapshot));
};

/** A snapshot with no announced version of either document. Pure. */
export const emptyLegalSnapshot = (now = new Date()): LegalSnapshot =>
  legalSnapshotOf([], now);

/** Forgets the per-request snapshot, e.g. after this request announced a version. */
export const forgetLegalSnapshot = (c: Context) => {
  perRequest.delete(c);
};

/** The Terms version numbers a member has accepted. */
export const readAcceptedTermsVersions = async (
  db: Database,
  userId: number,
): Promise<number[]> => {
  const rows = await db
    .select({ version: core_legal_versions.version })
    .from(core_legal_acceptances)
    .innerJoin(
      core_legal_versions,
      eq(core_legal_versions.id, core_legal_acceptances.versionId),
    )
    .where(
      and(
        eq(core_legal_acceptances.userId, userId),
        eq(core_legal_versions.kind, "terms"),
      ),
    );

  return rows.map(row => row.version);
};

/**
 * A member's standing against the Terms, from an authoritative read.
 * `inactive` while no Terms version is effective. Server-only.
 */
export const loadTermsStanding = async (
  c: Context,
  userId: number,
): Promise<TermsStanding> => {
  const snapshot = await loadLegalSnapshot(c);
  if (!snapshot.terms.effective) return { status: "inactive" };

  return resolveTermsStanding(
    snapshot.terms,
    await readAcceptedTermsVersions(c.get("db"), userId),
  );
};

/** A version row in list form, with its title in `languageCode`. */
export const legalVersionSummaryOf = (
  row: LegalVersionMeta & { translations: LegalTranslation[] },
  state: LegalDocumentState<LegalVersionMeta>,
  now: Date,
  languageCode?: string,
): LegalVersionSummary => ({
  action: row.action,
  announcedAt: row.announcedAt.toISOString(),
  effectiveAt: row.effectiveAt.toISOString(),
  id: row.id,
  kind: row.kind,
  status: legalVersionStatus(row, state.effective?.version ?? null, now),
  title:
    pickLegalTranslation(
      row.translations,
      languageCode,
      row.defaultLanguageCode,
    )?.translation.title ?? "",
  version: row.version,
});
