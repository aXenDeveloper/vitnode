import { z } from "@hono/zod-openapi";

import { LEGAL_DELIVERY_STATUSES } from "@/database/legal";
import {
  LEGAL_TERMS_ACTIONS,
  zodLegalDocumentKind,
  zodLegalTranslation,
  zodLegalVersionSummary,
} from "@/lib/legal";

export const zodLegalDeliveryCounts = z.object(
  Object.fromEntries(
    LEGAL_DELIVERY_STATUSES.map(status => [status, z.number().int()]),
  ) as Record<(typeof LEGAL_DELIVERY_STATUSES)[number], z.ZodNumber>,
);

export const zodAdminLegalVersion = zodLegalVersionSummary.extend({
  campaign: z
    .object({
      completedAt: z.string().nullable(),
      status: z.enum(["fanning_out", "sending", "done"]),
    })
    .nullable(),
  deliveries: zodLegalDeliveryCounts,
  /** Terms only: members who accepted exactly this version. */
  acceptances: z.number().int(),
  publishedBy: z.object({ id: z.number().int(), name: z.string() }).nullable(),
});

export const zodAdminLegalDraft = z.object({
  revision: z.number().int(),
  sourceVersion: z.number().int().nullable(),
  announcedVersion: z.number().int().nullable(),
  effectiveAt: z.string().nullable(),
  termsAction: z.enum(LEGAL_TERMS_ACTIONS),
  translations: z.array(zodLegalTranslation),
  updatedAt: z.string().nullable(),
  updatedBy: z.object({ id: z.number().int(), name: z.string() }).nullable(),
});

export const zodAdminLegalOverview = z.object({
  /** The database clock, so the AdminCP can show times relative to it. */
  serverNow: z.string(),
  defaultLanguageCode: z.string(),
  /** Whether a transactional email adapter is configured (required to announce). */
  emailConfigured: z.boolean(),
  documents: z.array(
    z.object({
      kind: zodLegalDocumentKind,
      effective: zodAdminLegalVersion.nullable(),
      upcoming: zodAdminLegalVersion.nullable(),
      draft: zodAdminLegalDraft.omit({ translations: true }).extend({
        languages: z.array(z.string()),
      }),
      versions: z.array(zodAdminLegalVersion),
    }),
  ),
});

export const zodAdminLegalVersionDetail = zodAdminLegalVersion.extend({
  defaultLanguageCode: z.string(),
  translations: z.array(zodLegalTranslation),
});

export const zodLegalAdminError = z.looseObject({ code: z.string() });
