import type { Context } from "hono";

import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { ACCOUNT_HOLD_SOURCES } from "@/database/account-holds";
import {
  AccountHoldError,
  listAccountHolds,
  placeAccountHold,
  releaseAccountHold,
} from "@/lib/account-holds/holds";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  ACCOUNT_HOLD_NOTE_MAX_LENGTH,
  ACCOUNT_HOLD_REASONS,
} from "@/lib/shared/account-holds";

import { currentAdminUser } from "../../staff/lib/staff-entry-guards";
import { assertCanEditAdminTarget } from "../lib/assert-edit-user-permission";
import {
  findTargetUserId,
  parseEntityId,
  USER_NOT_FOUND,
  userNotFoundResponse,
  zodTargetUserIdParam,
  zodTargetUserParams,
} from "../lib/target-user";

const zodHoldParty = z.object({
  source: z.enum(ACCOUNT_HOLD_SOURCES),
  /** `null` for the system, and for staff whose account is gone. */
  user: z.object({ id: z.number().int(), name: z.string() }).nullable(),
});

const zodAccountHold = z.object({
  createdAt: z.date(),
  /** `null` until somebody releases it. */
  expiresAt: z.date().nullable(),
  id: z.number().int(),
  /** For staff only. */
  note: z.string().nullable(),
  placedBy: zodHoldParty,
  reason: z.enum(ACCOUNT_HOLD_REASONS),
  releasedAt: z.date().nullable(),
  /** `null` while active, and when it ended by its date. */
  releasedBy: zodHoldParty.nullable(),
});

const zodAccountHolds = z.object({
  active: z.array(zodAccountHold),
  /** The latest holds that are over, newest first. */
  history: z.array(zodAccountHold),
});

const holdsResponse = (description: string) => ({
  content: { "application/json": { schema: zodAccountHolds } },
  description,
});

const HOLD_CONFLICTS = ["already_held", "last_root", "not_active"] as const;

const HOLD_BAD_REQUESTS = ["invalid_expiry", "self"] as const;

const badRequestResponse = (description: string) => ({
  content: {
    "application/json": {
      schema: z.object({ error: z.enum(HOLD_BAD_REQUESTS) }),
    },
  },
  description,
});

const conflictResponse = (description: string) => ({
  content: {
    "application/json": {
      schema: z.object({ error: z.enum(HOLD_CONFLICTS) }),
    },
  },
  description,
});

const holdFailure = (c: Context, error: unknown) => {
  if (!(error instanceof AccountHoldError)) throw error;

  switch (error.code) {
    case "actor_held":
      return c.body(null, 403);
    case "already_held":
    case "last_root":
    case "not_active":
      return c.json({ error: error.code }, 409);
    case "invalid_expiry":
    case "self":
      return c.json({ error: error.code }, 400);
    case "not_found":
      return c.json({ error: "Hold not found" }, 404);
    case "user_not_found":
      return c.json(USER_NOT_FOUND, 404);
  }
};

const actorOf = (c: Context) => ({
  type: "staff" as const,
  userId: currentAdminUser(c).id,
});

export const listUserHoldsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canManageHolds,
  route: {
    method: "get",
    description:
      "A user's account holds: the active ones that keep them from signing in, and the latest that are over, with reasons, staff notes and who placed or released each (Admin only)",
    path: "/{id}/holds",
    request: { params: zodTargetUserParams },
    responses: {
      200: holdsResponse("Active holds and recent history"),
      403: { description: "Access Denied" },
      404: userNotFoundResponse,
    },
  },
  handler: async c => {
    const userId = await findTargetUserId(c, c.req.valid("param").id);
    if (userId === null) return c.json(USER_NOT_FOUND, 404);

    return c.json(await listAccountHolds(c, userId), 200, {
      "Cache-Control": "private, no-store",
    });
  },
});

export const placeUserHoldAdminRoute = buildRoute({
  confirmIdentity: true,
  adminStaffPermission: coreStaffPermissions.admin.users.canManageHolds,
  route: {
    method: "post",
    description:
      "Put a user's account on hold: signs them out of every device, cancels pending sign-ins and recovery links, and refuses every sign-in method until the hold is released or expires. The account, its content, second factors and connected accounts stay. Audited; the user is not notified (Admin only)",
    path: "/{id}/holds",
    request: {
      params: zodTargetUserParams,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.strictObject({
              /** Left out or `null`: until released. Not allowed for `identity_review`. */
              expiresAt: z.coerce
                .date()
                .nullable()
                .optional()
                .openapi({ example: "2027-01-31T12:00:00.000Z" }),
              note: z
                .string()
                .trim()
                .max(ACCOUNT_HOLD_NOTE_MAX_LENGTH)
                .optional(),
              reason: z.enum(ACCOUNT_HOLD_REASONS),
            }),
          },
        },
      },
    },
    responses: {
      201: holdsResponse("Hold placed; the user's holds as they are now"),
      400: badRequestResponse(
        "`self`: your own account. `invalid_expiry`: the date has passed, or the reason needs a manual release",
      ),
      403: { description: "Access Denied" },
      404: userNotFoundResponse,
      409: conflictResponse(
        "`already_held`: an active hold with this reason exists. `last_root`: no other root administrator could still sign in",
      ),
    },
  },
  handler: async c => {
    const userId = await findTargetUserId(c, c.req.valid("param").id);
    if (userId === null) return c.json(USER_NOT_FOUND, 404);
    await assertCanEditAdminTarget(c, userId);

    const { expiresAt, note, reason } = c.req.valid("json");
    try {
      await placeAccountHold(c, {
        actor: actorOf(c),
        expiresAt,
        note: note === "" ? null : note,
        reason,
        userId,
      });
    } catch (error) {
      return holdFailure(c, error);
    }

    return c.json(await listAccountHolds(c, userId), 201, {
      "Cache-Control": "private, no-store",
    });
  },
});

export const releaseUserHoldAdminRoute = buildRoute({
  confirmIdentity: true,
  adminStaffPermission: coreStaffPermissions.admin.users.canManageHolds,
  route: {
    method: "post",
    description:
      "Release one of a user's active holds and leave the others. The user may sign in afresh once none is left; old sessions and links stay invalid, and a suspension or scheduled deletion is not touched. Audited (Admin only)",
    path: "/{id}/holds/{holdId}/release",
    request: {
      params: zodTargetUserParams.extend({ holdId: zodTargetUserIdParam }),
    },
    responses: {
      200: holdsResponse("Hold released; the user's holds as they are now"),
      400: badRequestResponse("`self`: your own account"),
      403: { description: "Access Denied" },
      404: {
        ...userNotFoundResponse,
        description: "No such user, or no such hold on this user",
      },
      409: conflictResponse("`not_active`: already released or expired"),
    },
  },
  handler: async c => {
    const { holdId, id } = c.req.valid("param");
    const userId = await findTargetUserId(c, id);
    if (userId === null) return c.json(USER_NOT_FOUND, 404);
    await assertCanEditAdminTarget(c, userId);

    const parsedHoldId = parseEntityId(holdId);
    if (parsedHoldId === null) return c.json({ error: "Hold not found" }, 404);

    try {
      await releaseAccountHold(c, {
        actor: actorOf(c),
        holdId: parsedHoldId,
        userId,
      });
    } catch (error) {
      return holdFailure(c, error);
    }

    return c.json(await listAccountHolds(c, userId), 200, {
      "Cache-Control": "private, no-store",
    });
  },
});
