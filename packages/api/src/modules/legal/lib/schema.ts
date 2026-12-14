import { z } from "@hono/zod-openapi";

import {
  zodLegalDocumentKind,
  zodLegalVersionDetail,
  zodLegalVersionSummary,
} from "@/lib/legal";

export const zodLegalKindParam = z.object({ kind: zodLegalDocumentKind });

export const zodLegalVersionParam = z.object({
  kind: zodLegalDocumentKind,
  version: z.coerce.number().int().min(1),
});

export const zodLegalLocaleQuery = z.object({
  locale: z.string().min(1).max(20).optional(),
});

export const zodLegalCurrent = z.object({
  effective: zodLegalVersionDetail.nullable(),
  upcoming: zodLegalVersionSummary.nullable(),
});

export const zodLegalHistory = z.object({
  versions: z.array(zodLegalVersionSummary),
});

export const zodLegalComparison = z.object({
  after: zodLegalVersionDetail,
  before: zodLegalVersionDetail.nullable(),
  /** Both sides could not be shown in one language. */
  languageMismatch: z.boolean(),
});

export const zodTermsStanding = z.discriminatedUnion("status", [
  z.object({ status: z.literal("inactive") }),
  z.object({
    effectiveVersion: z.number().int(),
    lastAcceptedVersion: z.number().int(),
    status: z.literal("cleared"),
  }),
  z.object({
    effectiveVersion: z.number().int(),
    lastAcceptedVersion: z.number().int().nullable(),
    minimumVersion: z.number().int(),
    status: z.literal("required"),
  }),
]);

export const zodLegalNotFound = z.object({ code: z.literal("NOT_FOUND") });
