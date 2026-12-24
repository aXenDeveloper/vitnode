import type { Context } from "hono";

import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { SanctionError } from "@/lib/moderation/sanctions/write";
import { SANCTION_TYPES } from "@/lib/moderation/warnings";
import {
  errorSchema,
  reportPersonSchema,
} from "@/modules/moderation/moderation.schema";
import {
  body,
  revokeSchema,
  sanctionInputSchema,
} from "@/modules/moderation/warnings.schema";
import { json } from "@/modules/openapi";

import {
  applyRoleSanction,
  assertCanSanctionRole,
  listRoleSanctions,
  revokeRoleSanction,
} from "../lib/role-sanctions";

const zodRoleSanction = z.object({
  createdBy: reportPersonSchema.nullable(),
  endsAt: z.date().nullable(),
  id: z.number(),
  /** For staff only. */
  reason: z.string().nullable(),
  revokedAt: z.date().nullable(),
  revokedBy: reportPersonSchema.nullable(),
  revokeReason: z.string().nullable(),
  startsAt: z.date(),
  type: z.enum(SANCTION_TYPES),
});

const zodRoleSanctions = z.object({
  active: z.array(zodRoleSanction),
  /** Why this admin cannot sanction the role at all. */
  blocked: z.enum(["guest_role", "own_role", "root_role"]).nullable(),
  /** The latest ended or lifted ones, newest first. */
  history: z.array(zodRoleSanction),
  /** Members a sanction reaches now. Root members are left alone. */
  memberCount: z.number().int(),
});

const params = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 1 }),
});

const NOT_FOUND = { error: "not_found" };
const NO_STORE = { "Cache-Control": "private, no-store" };

const responses = (description: string) => ({
  200: json(zodRoleSanctions, description),
  403: { description: "Access Denied" },
  404: json(errorSchema, "No such role, or no such sanction on this role"),
});

const refusals = {
  400: json(
    errorSchema,
    "`guest_role`, `root_role` or `own_role`: this role cannot be sanctioned. `invalid_end`: the date has passed or is too far",
  ),
  409: json(errorSchema, "The state changed, or the key was used elsewhere"),
};

const answer = async (c: Context, roleId: number) => {
  const sanctions = await listRoleSanctions(c, roleId);

  return sanctions ? c.json(sanctions, 200, NO_STORE) : c.json(NOT_FOUND, 404);
};

const failure = (c: Context, error: unknown) => {
  if (!(error instanceof SanctionError)) throw error;

  return error.code === "not_found"
    ? c.json(NOT_FOUND, 404)
    : c.json({ error: error.code }, 400);
};

export const listRoleSanctionsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canManageSanctions,
  route: {
    method: "get",
    description:
      "A role's sanctions: the active ones, the latest that are over, and how many members they reach (Admin only)",
    path: "/{id}/sanctions",
    request: { params },
    responses: responses("Active sanctions and recent history"),
  },
  handler: async c => await answer(c, c.req.valid("param").id),
});

export const applyRoleSanctionAdminRoute = buildRoute({
  confirmIdentity: true,
  adminStaffPermission: coreStaffPermissions.admin.roles.canManageSanctions,
  route: {
    method: "post",
    description:
      "Sanction a role: everyone who holds it now or later, as their primary or a secondary role, except root members. Also needs `can_edit`, and `can_edit_admin` for a staff role or one some staff hold. One entry in the log and one event for the role; members are not notified. Retrying with the same `idempotencyKey` changes nothing (Admin only)",
    path: "/{id}/sanctions",
    request: { params, ...body(sanctionInputSchema) },
    responses: {
      ...responses("Applied; the role's sanctions now"),
      ...refusals,
    },
  },
  handler: async c => {
    const { id: roleId } = c.req.valid("param");
    await assertCanSanctionRole(c, roleId);
    try {
      await applyRoleSanction(c, { ...c.req.valid("json"), roleId });
    } catch (error) {
      return failure(c, error);
    }

    return await answer(c, roleId);
  },
});

export const revokeRoleSanctionAdminRoute = buildRoute({
  confirmIdentity: true,
  adminStaffPermission: coreStaffPermissions.admin.roles.canManageSanctions,
  route: {
    method: "post",
    description:
      "Lift one sanction of a role with a reason. The role's other sanctions, and those of its members, keep applying (Admin only)",
    path: "/{id}/sanctions/{sanctionId}/revoke",
    request: {
      params: params.extend({
        sanctionId: z.coerce.number().int().positive(),
      }),
      ...body(revokeSchema),
    },
    responses: {
      ...responses("Lifted; the role's sanctions now"),
      ...refusals,
    },
  },
  handler: async c => {
    const { id: roleId, sanctionId } = c.req.valid("param");
    await assertCanSanctionRole(c, roleId);
    try {
      const outcome = await revokeRoleSanction(c, {
        id: sanctionId,
        reason: c.req.valid("json").reason,
        roleId,
      });
      if (outcome === "already_revoked") {
        return c.json({ error: outcome }, 409);
      }
    } catch (error) {
      return failure(c, error);
    }

    return await answer(c, roleId);
  },
});
