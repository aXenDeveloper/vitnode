import { z } from "@hono/zod-openapi";

import {
  ROLE_GRANT_END_REASONS,
  ROLE_GRANT_MAX_DAYS,
  ROLE_GRANT_SLOTS,
  ROLE_GRANT_SOURCES,
} from "@/lib/shared/role-automation";

export const zodRoleRef = z.object({
  color: z.string().nullable(),
  id: z.number(),
  name: z.array(z.object({ languageCode: z.string(), name: z.string() })),
});

export const zodGrantUser = z.object({
  avatarColor: z.string(),
  avatarUrl: z.string().nullable(),
  id: z.number(),
  name: z.string(),
  nameCode: z.string(),
});

/** One temporary role, as every AdminCP surface shows it. */
export const zodRoleGrant = z.object({
  createdBy: z.object({ id: z.number(), name: z.string() }).nullable(),
  createdAt: z.date(),
  endedAt: z.date().nullable(),
  endReason: z.enum(ROLE_GRANT_END_REASONS).nullable(),
  expiresAt: z.date().nullable(),
  id: z.number(),
  note: z.string().nullable(),
  /** Primary grants: the role the member returns to. */
  previousRole: zodRoleRef.nullable(),
  role: zodRoleRef,
  slot: z.enum(ROLE_GRANT_SLOTS),
  source: z.enum(ROLE_GRANT_SOURCES),
  sourceRef: z.string().nullable(),
  startsAt: z.date(),
  user: zodGrantUser,
});

export const zodGrantDays = z.number().int().min(1).max(ROLE_GRANT_MAX_DAYS);

/** Either a number of days or an exact end date. */
export const zodGrantExpiry = z
  .object({
    days: zodGrantDays.optional(),
    expiresAt: z.coerce.date().optional(),
  })
  .refine(
    body => (body.days === undefined) !== (body.expiresAt === undefined),
    { message: "Give either days or expiresAt" },
  );

export const grantIdParams = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 1 }),
});
