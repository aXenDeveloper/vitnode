import { z } from "@hono/zod-openapi";
import { and, desc, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { core_legal_acceptances, core_legal_versions } from "@/database/legal";
import { core_users } from "@/database/users";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  LEGAL_MEMBER_TERMS_STATES,
  LEGAL_TERMS_ACTIONS,
  legalVersionStatus,
  pickLegalTranslation,
  resolveMemberTermsStates,
} from "@/lib/legal";
import { readLegalClock } from "@/lib/legal.server";

const { legal } = coreStaffPermissions.admin;

const zodAdminMemberTerms = z.object({
  standing: z.object({
    status: z.enum(["cleared", "required", "inactive"]),
    effectiveVersion: z.number().int().nullable(),
    lastAcceptedVersion: z.number().int().nullable(),
  }),
  /** Every announced Terms version, newest first. */
  versions: z.array(
    z.object({
      version: z.number().int(),
      title: z.string(),
      action: z.enum(LEGAL_TERMS_ACTIONS),
      effectiveAt: z.string(),
      status: z.enum(["upcoming", "effective", "archived"]),
      state: z.enum(LEGAL_MEMBER_TERMS_STATES),
      acceptance: z
        .object({
          acceptedAt: z.string(),
          languageCode: z.string(),
          source: z.string(),
        })
        .nullable(),
    }),
  ),
});

export type AdminMemberTerms = z.output<typeof zodAdminMemberTerms>;

/** One member's Terms of Service standing and every version's state for them. */
export const showMemberTermsAdminRoute = buildRoute({
  adminStaffPermission: legal.canViewRecords,
  route: {
    method: "get",
    description:
      "One member's Terms of Service standing and, for every announced version, whether they accepted it (when, in which language, where) or still have to (Admin only).",
    path: "/members/{id}",
    request: {
      params: z.object({ id: z.coerce.number().int().min(1) }),
      query: z.object({ locale: z.string().min(1).max(20).optional() }),
    },
    responses: {
      200: {
        content: { "application/json": { schema: zodAdminMemberTerms } },
        description: "The member's Terms",
      },
      403: { description: "Access Denied" },
      404: { description: "User not found" },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { locale } = c.req.valid("query");
    const db = c.get("db");
    const [[user], rows, acceptances, now] = await Promise.all([
      db
        .select({ id: core_users.id })
        .from(core_users)
        .where(eq(core_users.id, id))
        .limit(1),
      db
        .select()
        .from(core_legal_versions)
        .where(eq(core_legal_versions.kind, "terms"))
        .orderBy(desc(core_legal_versions.version)),
      db
        .select({
          acceptedAt: core_legal_acceptances.acceptedAt,
          languageCode: core_legal_acceptances.languageCode,
          source: core_legal_acceptances.source,
          version: core_legal_versions.version,
        })
        .from(core_legal_acceptances)
        .innerJoin(
          core_legal_versions,
          eq(core_legal_versions.id, core_legal_acceptances.versionId),
        )
        .where(
          and(
            eq(core_legal_acceptances.userId, id),
            eq(core_legal_versions.kind, "terms"),
          ),
        ),
      readLegalClock(db),
    ]);
    if (!user) throw new HTTPException(404);

    const language = locale ?? c.get("i18n").resolveLocale();
    const acceptanceOf = new Map(acceptances.map(row => [row.version, row]));
    const { standing, versions } = resolveMemberTermsStates(
      rows,
      acceptances.map(row => row.version),
      now,
    );
    const effectiveVersion =
      standing.status === "inactive" ? null : standing.effectiveVersion;
    c.header("Cache-Control", "private, no-store");

    return c.json(
      {
        standing: {
          effectiveVersion,
          lastAcceptedVersion:
            standing.status === "inactive"
              ? null
              : standing.lastAcceptedVersion,
          status: standing.status,
        },
        versions: versions.map(({ state, version: row }) => {
          const acceptance = acceptanceOf.get(row.version);

          return {
            acceptance: acceptance
              ? {
                  acceptedAt: acceptance.acceptedAt.toISOString(),
                  languageCode: acceptance.languageCode,
                  source: acceptance.source,
                }
              : null,
            action: row.action,
            effectiveAt: row.effectiveAt.toISOString(),
            state,
            status: legalVersionStatus(row, effectiveVersion, now),
            title:
              pickLegalTranslation(
                row.translations,
                language,
                row.defaultLanguageCode,
              )?.translation.title ?? "",
            version: row.version,
          };
        }),
      },
      200,
    );
  },
});
