import { z } from "@hono/zod-openapi";

import { BAN_KINDS, BAN_LIMITS, BAN_SCOPES } from "@/lib/moderation/bans";
import { reportPersonSchema } from "@/modules/moderation/moderation.schema";

export const banIdParams = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 1 }),
});

/** One ban list entry as the AdminCP shows it. */
export const banSchema = z.object({
  id: z.number(),
  kind: z.enum(BAN_KINDS),
  value: z.string(),
  scope: z.enum(BAN_SCOPES),
  reason: z.string().nullable(),
  sanctionId: z.number().nullable(),
  hits: z.number(),
  lastHitAt: z.date().nullable(),
  expiresAt: z.date().nullable(),
  /** `false` once `expiresAt` has passed; expired entries never match. */
  active: z.boolean(),
  createdAt: z.date(),
  createdBy: reportPersonSchema.nullable(),
});

export const createBanSchema = z.object({
  kind: z.enum(BAN_KINDS),
  /**
   * `ip`: an address or CIDR range (a bare IPv6 address bans its `/64`).
   * `email`: one address. `email_domain`: a domain, which also bans its subdomains.
   */
  value: z.string().trim().min(1).max(BAN_LIMITS.valueMaxLength),
  scope: z.enum(BAN_SCOPES),
  reason: z
    .string()
    .trim()
    .max(BAN_LIMITS.reasonMaxLength)
    .nullish()
    .transform(value => (value === "" ? null : (value ?? null))),
  /** `null` never expires. */
  expiresAt: z.iso.datetime().nullable(),
});

export const checkBanSchema = z
  .object({
    email: z.string().trim().max(BAN_LIMITS.valueMaxLength).optional(),
    ip: z.string().trim().max(64).optional(),
  })
  .refine(body => Boolean(body.email) || Boolean(body.ip), {
    message: "email_or_ip_required",
  });

/** The entry a check matched, without hit counts. */
export const banMatchSchema = z
  .object({
    id: z.number(),
    kind: z.enum(BAN_KINDS),
    value: z.string(),
    scope: z.enum(BAN_SCOPES),
  })
  .nullable();

export const banErrorSchema = z.object({ error: z.string() });
