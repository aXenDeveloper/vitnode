import { z } from "@hono/zod-openapi";
import { desc, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import {
  core_legal_acceptances,
  core_legal_notice_dismissals,
  core_legal_versions,
} from "@/database/legal";
import {
  legalPrivacyNoticeDismissedEvent,
  legalTermsAcceptedEvent,
} from "@/events/legal";
import {
  type LegalTranslation,
  pickLegalTranslation,
  resolveTermsStanding,
  zodLegalVersionDetail,
  zodTermsVersionSupersededError,
} from "@/lib/legal";
import {
  acceptTermsVersion,
  dismissPrivacyNotice,
  TermsVersionSupersededError,
  throwTermsSuperseded,
} from "@/lib/legal-accept.server";
import {
  forgetLegalSnapshot,
  loadLegalSnapshot,
  readAcceptedTermsVersions,
} from "@/lib/legal.server";

import {
  comparisonLanguage,
  legalVersionDetailOf,
  readLegalVersion,
} from "../lib/read";
import { zodLegalLocaleQuery, zodTermsStanding } from "../lib/schema";

const requireUser = (user: null | undefined | { id: number }) => {
  if (!user) throw new HTTPException(401);

  return user;
};

/**
 * What the acceptance screen shows: the effective Terms, the member's
 * standing, and the last version they accepted in the same language, so the
 * screen compares against what they agreed to even when several versions
 * were released since. `lastAccepted` is `null` when they never accepted one.
 */
export const termsAcceptanceRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "get",
    description:
      "The effective Terms of Service for the signed-in member, with their standing and their last accepted version for comparison (private).",
    path: "/terms/acceptance",
    request: { query: zodLegalLocaleQuery },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              effective: zodLegalVersionDetail.nullable(),
              lastAccepted: zodLegalVersionDetail.nullable(),
              languageMismatch: z.boolean(),
              standing: zodTermsStanding,
            }),
          },
        },
        description: "Acceptance state",
      },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireUser(c.get("user"));
    const { locale } = c.req.valid("query");
    const db = c.get("db");
    const snapshot = await loadLegalSnapshot(c);
    c.header("Cache-Control", "private, no-store");
    const effectiveMeta = snapshot.terms.effective;
    if (!effectiveMeta) {
      return c.json(
        {
          effective: null,
          languageMismatch: false,
          lastAccepted: null,
          standing: { status: "inactive" as const },
        },
        200,
      );
    }
    const accepted = await readAcceptedTermsVersions(db, user.id);
    const standing = resolveTermsStanding(snapshot.terms, accepted);
    const effective = await readLegalVersion(
      db,
      "terms",
      effectiveMeta.version,
    );
    if (!effective) throw new HTTPException(500);
    const lastAccepted =
      standing.status === "inactive" ? null : standing.lastAcceptedVersion;
    const lastVersion =
      lastAccepted !== null && lastAccepted < effective.version
        ? lastAccepted
        : null;
    const last =
      lastVersion === null
        ? undefined
        : await readLegalVersion(db, "terms", lastVersion);
    const { languageCode, mismatch } = comparisonLanguage(
      last,
      effective,
      locale ?? c.get("i18n").resolveLocale(),
    );

    return c.json(
      {
        effective: legalVersionDetailOf(effective, snapshot, languageCode),
        languageMismatch: mismatch,
        lastAccepted: last
          ? legalVersionDetailOf(last, snapshot, languageCode)
          : null,
        standing,
      },
      200,
    );
  },
});

/**
 * Records that the signed-in member accepts the exact Terms version they
 * were shown. Exempt from the Terms policy (it is how a member clears it).
 */
export const acceptTermsRoute = buildRoute({
  allowWhenOffline: true,
  termsAcceptance: "exempt",
  route: {
    method: "post",
    description:
      "Accept the effective Terms of Service version. The version and language must be the ones displayed; a superseded version answers 409 with the current one. Retrying the same version is idempotent (private).",
    path: "/terms/accept",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              /** Explicit acceptance: the member pressed the accept button. */
              accepted: z.literal(true),
              languageCode: z.string().min(1).max(20),
              version: z.number().int().min(1),
            }),
          },
        },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              created: z.boolean(),
              languageCode: z.string(),
              version: z.number().int(),
            }),
          },
        },
        description: "Accepted (or already accepted)",
      },
      401: { description: "Not signed in" },
      409: {
        content: {
          "application/json": { schema: zodTermsVersionSupersededError },
        },
        description: "The version is no longer the effective one",
      },
    },
  },
  handler: async c => {
    const user = requireUser(c.get("user"));
    const { languageCode, version } = c.req.valid("json");
    c.header("Cache-Control", "no-store");
    let result;
    try {
      result = await c.get("db").transaction(
        async tx =>
          await acceptTermsVersion(tx, {
            languageCode,
            source: "prompt",
            userId: user.id,
            version,
          }),
      );
    } catch (error) {
      if (error instanceof TermsVersionSupersededError) {
        return throwTermsSuperseded(error);
      }
      throw error;
    }
    forgetLegalSnapshot(c);
    if (result.created) {
      await c.get("events").emit(legalTermsAcceptedEvent, {
        languageCode: result.languageCode,
        source: "prompt",
        userId: user.id,
        version: result.version,
        versionId: result.versionId,
      });
    }

    return c.json(
      {
        created: result.created,
        languageCode: result.languageCode,
        version: result.version,
      },
      200,
    );
  },
});

/**
 * Closes the notice of one Privacy Policy version for the signed-in member.
 * A dismissal, not consent; it never writes a Terms acceptance.
 */
export const dismissPrivacyNoticeRoute = buildRoute({
  allowWhenOffline: true,
  termsAcceptance: "exempt",
  route: {
    method: "post",
    description:
      "Dismiss the notice of a Privacy Policy version for the signed-in member. Informational only (private).",
    path: "/privacy/dismiss",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({ version: z.number().int().min(1) }),
          },
        },
      },
    },
    responses: {
      204: { description: "Dismissed" },
      401: { description: "Not signed in" },
      404: {
        description: "No announced Privacy Policy version with that number",
      },
    },
  },
  handler: async c => {
    const user = requireUser(c.get("user"));
    const { version } = c.req.valid("json");
    const result = await dismissPrivacyNotice(c.get("db"), {
      userId: user.id,
      version,
    });
    if (!result) throw new HTTPException(404);
    if (result.created) {
      await c.get("events").emit(legalPrivacyNoticeDismissedEvent, {
        userId: user.id,
        version,
        versionId: result.versionId,
      });
    }

    return c.body(null, 204);
  },
});

/** The signed-in member's own legal records, for account settings. */
export const myLegalRecordsRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "get",
    description:
      "The Terms of Service versions the signed-in member accepted and the Privacy Policy notices they dismissed, newest first (private).",
    path: "/me",
    request: { query: zodLegalLocaleQuery },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              acceptances: z.array(
                z.object({
                  acceptedAt: z.string(),
                  languageCode: z.string(),
                  source: z.string(),
                  title: z.string(),
                  version: z.number().int(),
                }),
              ),
              dismissals: z.array(
                z.object({
                  dismissedAt: z.string(),
                  title: z.string(),
                  version: z.number().int(),
                }),
              ),
            }),
          },
        },
        description: "Records",
      },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireUser(c.get("user"));
    const { locale } = c.req.valid("query");
    const language = locale ?? c.get("i18n").resolveLocale();
    const db = c.get("db");
    const [acceptances, dismissals] = await Promise.all([
      db
        .select({
          acceptedAt: core_legal_acceptances.acceptedAt,
          defaultLanguageCode: core_legal_versions.defaultLanguageCode,
          languageCode: core_legal_acceptances.languageCode,
          source: core_legal_acceptances.source,
          translations: core_legal_versions.translations,
          version: core_legal_versions.version,
        })
        .from(core_legal_acceptances)
        .innerJoin(
          core_legal_versions,
          eq(core_legal_versions.id, core_legal_acceptances.versionId),
        )
        .where(eq(core_legal_acceptances.userId, user.id))
        .orderBy(desc(core_legal_acceptances.acceptedAt)),
      db
        .select({
          defaultLanguageCode: core_legal_versions.defaultLanguageCode,
          dismissedAt: core_legal_notice_dismissals.dismissedAt,
          translations: core_legal_versions.translations,
          version: core_legal_versions.version,
        })
        .from(core_legal_notice_dismissals)
        .innerJoin(
          core_legal_versions,
          eq(core_legal_versions.id, core_legal_notice_dismissals.versionId),
        )
        .where(eq(core_legal_notice_dismissals.userId, user.id))
        .orderBy(desc(core_legal_notice_dismissals.dismissedAt)),
    ]);
    const titleOf = (row: {
      defaultLanguageCode: string;
      translations: LegalTranslation[];
    }) =>
      pickLegalTranslation(row.translations, language, row.defaultLanguageCode)
        ?.translation.title ?? "";
    c.header("Cache-Control", "private, no-store");

    return c.json(
      {
        acceptances: acceptances.map(row => ({
          acceptedAt: row.acceptedAt.toISOString(),
          languageCode: row.languageCode,
          source: row.source,
          title: titleOf(row),
          version: row.version,
        })),
        dismissals: dismissals.map(row => ({
          dismissedAt: row.dismissedAt.toISOString(),
          title: titleOf(row),
          version: row.version,
        })),
      },
      200,
    );
  },
});
