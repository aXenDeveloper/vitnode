import { z } from "@hono/zod-openapi";

import {
  ROLE_GRANT_MAX_DAYS,
  ROLE_GRANT_SLOTS,
  ROLE_PURCHASE_STATUSES,
} from "@/lib/shared/role-automation";

export const zodStoreRole = z.object({
  color: z.string().nullable(),
  id: z.number(),
  name: z.array(z.object({ languageCode: z.string(), name: z.string() })),
});

export const zodRolePackageInput = z.object({
  allowExtend: z.boolean(),
  /** Minor units (cents). */
  amount: z.number().int().positive().max(100_000_000),
  buyerRoleIds: z.array(z.number().int().positive()).max(100),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/)
    .transform(value => value.toLowerCase()),
  description: z.string().trim().max(500).nullable(),
  durationDays: z.number().int().min(1).max(ROLE_GRANT_MAX_DAYS),
  enabled: z.boolean(),
  providerId: z.string().max(100).nullable(),
  roleId: z.number().int().positive(),
  slot: z.enum(ROLE_GRANT_SLOTS),
});

export const zodRolePackage = zodRolePackageInput.extend({
  activeHolders: z.number(),
  createdAt: z.date(),
  id: z.number(),
  position: z.number(),
  role: zodStoreRole,
  sales: z.number(),
  updatedAt: z.date(),
});

export const zodRolePurchase = z.object({
  amount: z.number(),
  createdAt: z.date(),
  currency: z.string(),
  durationDays: z.number(),
  fulfilledAt: z.date().nullable(),
  grantId: z.number().nullable(),
  id: z.string(),
  packageId: z.number().nullable(),
  providerId: z.string(),
  role: zodStoreRole.nullable(),
  slot: z.enum(ROLE_GRANT_SLOTS),
  status: z.enum(ROLE_PURCHASE_STATUSES),
  user: z.object({
    avatarColor: z.string(),
    id: z.number(),
    name: z.string(),
    nameCode: z.string(),
  }),
});

export const zodPackageIdParams = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 1 }),
});
