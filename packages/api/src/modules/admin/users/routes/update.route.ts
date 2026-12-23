import { z } from "@hono/zod-openapi";
import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_languages } from "@/database/languages";
import { core_roles } from "@/database/roles";
import {
  core_users,
  core_users_role_grants,
  core_users_secondary_roles,
} from "@/database/users";
import { roleGrantEndedEvent } from "@/events/roles";
import { userUpdatedEvent } from "@/events/users";
import { isAccountHeld } from "@/lib/account-holds/auth-state";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { canonicalizeEmail } from "@/lib/email-canonical";
import { disconnectSuspendedMembers } from "@/lib/moderation/sanctions/connections";
import { isValidTimeZone } from "@/lib/notifications/digest-period";
import { revokeAccountRecoveryTokens } from "@/lib/recovery-tokens";
import { invalidateAllStaffPermissions } from "@/lib/staff-permission-cache";
import { matchesEmail } from "@/lib/user-email-lookup";
import {
  personalInformationChanges,
  USER_FIRST_NAME_MAX_LENGTH,
  USER_HEADLINE_MAX_LENGTH,
  USER_LAST_NAME_MAX_LENGTH,
  USER_PHONE_MAX_LENGTH,
  USER_PHONE_PATTERN,
} from "@/lib/user-personal-information";
import { getUserRoleIds } from "@/lib/user-roles";
import { assertIdentityConfirmed } from "@/models/identity-confirmation";
import { readRunningPrimaryGrant, RoleGrantsModel } from "@/models/role-grants";
import { invalidateSessionCacheForUser } from "@/models/session-revoke";
import { SsoConnectionModel } from "@/models/sso-connection";
import { assertCanChangeSanctionedMembership } from "@/modules/admin/roles/lib/role-sanctions";

import {
  assertCanAssignRoles,
  assertCanEditAdminTarget,
} from "../lib/assert-edit-user-permission";
import { adminUserAuditChanges } from "../lib/audit-changes";

const nameRegex = /^(?!.* {2})[\p{L}\p{N}._@ -]*$/u;
const CALENDAR_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const nullableText = (max: number) => z.string().max(max).nullable();

const utcMidnightOf = (date: string): Date => new Date(`${date}T00:00:00.000Z`);

const isCalendarDate = (value: string): boolean => {
  if (!CALENDAR_DATE_PATTERN.test(value)) return false;

  const date = utcMidnightOf(value);

  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
};

export const zodUpdateUserAdminSchema = z
  .object({
    email: z.email().toLowerCase().openapi({
      example: "test@test.com",
    }),
    name: z
      .string()
      .min(3)
      .refine(val => nameRegex.test(val), {
        error: "Invalid name",
      })
      .openapi({ example: "test" }),
    nameCode: z
      .string()
      .min(3)
      .max(255)
      .regex(/^[a-zA-Z0-9-]+$/, { error: "Invalid name code" })
      .openapi({ example: "test" }),
    roleId: z.number().int().positive().openapi({ example: 1 }),
    secondaryRoleIds: z
      .array(z.number().int().positive())
      .openapi({ example: [2, 3] }),
    firstName: nullableText(USER_FIRST_NAME_MAX_LENGTH).openapi({
      example: "Emirhan",
    }),
    lastName: nullableText(USER_LAST_NAME_MAX_LENGTH).openapi({
      example: "Boruch",
    }),
    phone: z
      .string()
      .max(USER_PHONE_MAX_LENGTH)
      .refine(value => value === "" || USER_PHONE_PATTERN.test(value), {
        error: "Invalid phone number",
      })
      .nullable()
      .openapi({ example: "+48 600 700 800" }),
    headline: nullableText(USER_HEADLINE_MAX_LENGTH).openapi({
      example: "Team Manager",
    }),
    showRealName: z.boolean().openapi({ example: true }),
    birthday: z
      .string()
      .refine(isCalendarDate, { error: "Invalid birthday" })
      .nullable()
      .openapi({ example: "1990-04-21" }),
    language: z.string().min(1).max(32).openapi({ example: "en" }),
    timeZone: z.string().max(64).nullable().openapi({
      example: "Europe/Warsaw",
    }),
    newsletter: z.boolean().openapi({ example: false }),
    /**
     * Needed when `roleId` changes while a temporary primary role runs:
     * `base` changes the role the member returns to when it ends. The other
     * two apply `roleId` right away: `end_grant` ends the temporary role,
     * `to_secondary` keeps it as a secondary role until its end date.
     */
    temporaryPrimaryRole: z
      .enum(["base", "end_grant", "to_secondary"])
      .openapi({ example: "base" }),
  })
  .partial()
  .refine(body => Object.values(body).some(value => value !== undefined), {
    error: "At least one field is required",
  });

export const updateUserAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canEdit,
  route: {
    method: "patch",
    description:
      "Update a user's account, roles, personal information and preferences by id (Admin only)",
    path: "/{id}",
    request: {
      params: z.object({
        id: z.string().openapi({ example: "1" }),
      }),
      body: {
        required: true,
        content: {
          "application/json": {
            schema: zodUpdateUserAdminSchema,
          },
        },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              id: z.number(),
              name: z.string(),
              email: z.email(),
              nameCode: z.string(),
            }),
          },
        },
        description: "User updated",
      },
      400: {
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
        description: "Invalid role, language or time zone",
      },
      403: {
        description: "Access Denied",
      },
      404: {
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
        description: "User not found",
      },
      409: {
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
        description:
          "Email or name already exists, `temporaryPrimaryRole` is needed, or `account_held`: the email of an account on hold cannot change, because that would free the address",
      },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const db = c.get("db");

    const userId = Number(id);
    if (!Number.isInteger(userId)) {
      return c.json({ error: "User not found" }, 404);
    }

    const [user] = await db
      .select({
        birthday: core_users.birthday,
        email: core_users.email,
        firstName: core_users.firstName,
        headline: core_users.headline,
        id: core_users.id,
        language: core_users.language,
        lastName: core_users.lastName,
        name: core_users.name,
        nameCode: core_users.nameCode,
        newsletter: core_users.newsletter,
        phone: core_users.phone,
        roleId: core_users.roleId,
        showRealName: core_users.showRealName,
        timeZone: core_users.timeZone,
      })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .limit(1);

    if (!user) {
      return c.json({ error: "User not found" }, 404);
    }

    await assertCanEditAdminTarget(c, userId);

    const values: Partial<typeof core_users.$inferInsert> = {};

    // Look up all unique identifiers together, retaining conflict precedence.
    const email =
      body.email === undefined ? undefined : matchesEmail(body.email);
    const name =
      body.name === undefined ? undefined : eq(core_users.name, body.name);
    const nameCode =
      body.nameCode === undefined
        ? undefined
        : eq(core_users.nameCode, body.nameCode);
    const match = or(email, name, nameCode);
    if (match) {
      const conflicts = await db
        .select({
          email: email ?? sql`false`,
          name: name ?? sql`false`,
          nameCode: nameCode ?? sql`false`,
        })
        .from(core_users)
        .where(and(match, ne(core_users.id, user.id)));
      if (conflicts.some(row => row.email))
        return c.json({ error: "Email already exists" }, 409);
      if (conflicts.some(row => row.name))
        return c.json({ error: "Name already exists" }, 409);
      if (conflicts.some(row => row.nameCode))
        return c.json({ error: "Name code already exists" }, 409);

      if (body.email !== undefined)
        values.email = canonicalizeEmail(body.email);
      if (body.name !== undefined) values.name = body.name;
      if (body.nameCode !== undefined) values.nameCode = body.nameCode;
    }

    if (body.language !== undefined) {
      const [language] = await db
        .select({ code: core_languages.code })
        .from(core_languages)
        .where(eq(core_languages.code, body.language))
        .limit(1);

      if (!language) {
        return c.json({ error: "Invalid language" }, 400);
      }

      values.language = language.code;
    }

    if (body.timeZone !== undefined) {
      if (body.timeZone !== null && !isValidTimeZone(body.timeZone)) {
        return c.json({ error: "Invalid time zone" }, 400);
      }

      values.timeZone = body.timeZone;
    }

    if (body.birthday !== undefined) {
      values.birthday =
        body.birthday === null ? null : utcMidnightOf(body.birthday);
    }

    if (body.newsletter !== undefined) {
      values.newsletter = body.newsletter;
    }

    const personalValues = personalInformationChanges(body);
    Object.assign(values, personalValues);

    const effectivePrimaryId = body.roleId ?? user.roleId;
    let secondaryRoleIds =
      body.secondaryRoleIds !== undefined
        ? [...new Set(body.secondaryRoleIds)].filter(
            id => id !== effectivePrimaryId,
          )
        : undefined;

    const roleIdsToValidate = [
      ...(body.roleId !== undefined ? [body.roleId] : []),
      ...(secondaryRoleIds ?? []),
    ];

    if (roleIdsToValidate.length > 0) {
      const existingRoles = await db
        .select({ id: core_roles.id, guest: core_roles.guest })
        .from(core_roles)
        .where(inArray(core_roles.id, roleIdsToValidate));
      const assignableRoleIds = new Set(
        existingRoles.filter(role => !role.guest).map(role => role.id),
      );

      if (roleIdsToValidate.some(id => !assignableRoleIds.has(id))) {
        return c.json({ error: "Invalid role" }, 400);
      }
    }

    // Every role being attached, in one check, before any of them is written.
    // Secondary roles carry the same weight as the primary one -
    // `loadStaffPermissions` reads them all - so guarding only `body.roleId`
    // left `secondaryRoleIds` as a way to hand out root without holding
    // `can_edit_admin`.
    if (roleIdsToValidate.length > 0) {
      await assertCanAssignRoles(c, roleIdsToValidate);
    }

    // A new address receives password resets, and a role can carry staff
    // permissions: either one hands the account, or the site, to someone else.
    if (
      (values.email !== undefined && values.email !== user.email) ||
      body.roleId !== undefined ||
      body.secondaryRoleIds !== undefined
    ) {
      await assertIdentityConfirmed(c);
    }

    // A temporary primary role is running: changing the primary role needs a
    // decision - change the role it returns to, end it now, or keep it as a
    // secondary role.
    const runningPrimaryGrant =
      body.roleId !== undefined && body.roleId !== user.roleId
        ? await readRunningPrimaryGrant(db, user.id)
        : undefined;
    if (runningPrimaryGrant && !body.temporaryPrimaryRole) {
      return c.json({ error: "primary_grant_active" }, 409);
    }
    const endedGrants: { id: number; roleId: number }[] = [];
    const movesToSecondary =
      runningPrimaryGrant !== undefined &&
      body.temporaryPrimaryRole === "to_secondary";

    if (
      body.roleId !== undefined &&
      (!runningPrimaryGrant || body.temporaryPrimaryRole !== "base")
    ) {
      values.roleId = body.roleId;
    }

    const previousSecondaryRows =
      secondaryRoleIds === undefined && !movesToSecondary
        ? []
        : await db
            .select({
              grantId: core_users_secondary_roles.grantId,
              roleId: core_users_secondary_roles.roleId,
            })
            .from(core_users_secondary_roles)
            .where(eq(core_users_secondary_roles.userId, user.id));
    const previousSecondaryRoleIds = previousSecondaryRows.map(
      row => row.roleId,
    );
    // A temporary secondary role staff keep stays owned by its grant.
    const secondaryGrantOf = new Map(
      previousSecondaryRows.flatMap(row =>
        row.grantId === null ? [] : [[row.roleId, row.grantId] as const],
      ),
    );
    let movedGrantId: null | number = null;
    if (movesToSecondary) {
      const { id, roleId } = runningPrimaryGrant;
      secondaryRoleIds ??= previousSecondaryRoleIds.filter(
        previousId => previousId !== body.roleId,
      );
      if (!secondaryRoleIds.includes(roleId)) {
        secondaryRoleIds = [...secondaryRoleIds, roleId];
      }
      // Already a secondary role for good: the grant has nothing left to undo,
      // and its end date must not take that role away.
      if (previousSecondaryRoleIds.includes(roleId)) {
        endedGrants.push({ id, roleId });
      } else {
        movedGrantId = id;
        secondaryGrantOf.set(roleId, id);
      }
    } else if (
      runningPrimaryGrant &&
      body.temporaryPrimaryRole === "end_grant"
    ) {
      endedGrants.push(runningPrimaryGrant);
    }

    // One they remove ends its grant.
    if (secondaryRoleIds !== undefined && secondaryGrantOf.size) {
      const kept = new Set(secondaryRoleIds);
      for (const [roleId, grantId] of secondaryGrantOf) {
        if (!kept.has(roleId)) {
          endedGrants.push({ id: grantId, roleId });
        }
      }
    }

    const changesRoles =
      body.roleId !== undefined || secondaryRoleIds !== undefined;
    if (changesRoles) {
      const before = new Set(await getUserRoleIds(c, user));
      const after = new Set([
        body.roleId ?? user.roleId,
        ...(secondaryRoleIds ?? [...before].filter(id => id !== user.roleId)),
      ]);
      // Whichever way it goes, the role the temporary one would have given back
      // does not come back.
      const { removed: dropped } = runningPrimaryGrant
        ? await new RoleGrantsModel(c).previewKeep(runningPrimaryGrant.id)
        : { removed: [] };
      await assertCanChangeSanctionedMembership(c, {
        added: [...after].filter(id => !before.has(id)),
        removed: [...before, ...dropped].filter(id => !after.has(id)),
        userId: user.id,
      });
    }

    // The role writes, the profile write and their audit entry commit together:
    // a role change is exactly what an audit trail is for.
    const updated = await db.transaction(async tx => {
      const changesEmail =
        values.email !== undefined && values.email !== user.email;
      if (changesEmail || changesRoles) {
        // The same lock a hold or a sanction takes, and a content write waits
        // for, so none slips past the other.
        await tx
          .select({ id: core_users.id })
          .from(core_users)
          .where(eq(core_users.id, user.id))
          .for("update");
      }
      if (changesEmail && (await isAccountHeld(tx, user.id))) {
        return "account_held";
      }

      if (secondaryRoleIds !== undefined) {
        await tx
          .delete(core_users_secondary_roles)
          .where(eq(core_users_secondary_roles.userId, user.id));

        if (secondaryRoleIds.length > 0) {
          await tx.insert(core_users_secondary_roles).values(
            secondaryRoleIds.map(roleId => ({
              grantId: secondaryGrantOf.get(roleId) ?? null,
              userId: user.id,
              roleId,
            })),
          );
        }
      }

      if (runningPrimaryGrant && body.temporaryPrimaryRole === "base") {
        await tx
          .update(core_users_role_grants)
          .set({ previousRoleId: body.roleId })
          .where(eq(core_users_role_grants.id, runningPrimaryGrant.id));
      }
      if (movedGrantId !== null) {
        await tx
          .update(core_users_role_grants)
          .set({ previousRoleId: null, slot: "secondary" })
          .where(eq(core_users_role_grants.id, movedGrantId));
      }
      if (endedGrants.length > 0) {
        await tx
          .update(core_users_role_grants)
          .set({
            endReason: "revoked",
            endedAt: new Date(),
            endedById: c.get("admin")?.user.id ?? null,
          })
          .where(
            and(
              inArray(
                core_users_role_grants.id,
                endedGrants.map(grant => grant.id),
              ),
              isNull(core_users_role_grants.endedAt),
            ),
          );
      }

      const [row] =
        Object.keys(values).length > 0
          ? await tx
              .update(core_users)
              .set(values)
              .where(eq(core_users.id, user.id))
              .returning({
                id: core_users.id,
                name: core_users.name,
                email: core_users.email,
                nameCode: core_users.nameCode,
              })
          : [];

      const changes = adminUserAuditChanges({
        after: values,
        before: user,
        secondaryRoleIds:
          secondaryRoleIds === undefined
            ? undefined
            : { after: secondaryRoleIds, before: previousSecondaryRoleIds },
      });
      if (changes) {
        await writeAuditLog(
          c,
          {
            action:
              changes.roleId || changes.secondaryRoleIds
                ? "user.roles_changed"
                : "user.updated",
            changes,
            target: {
              id: user.id,
              label: row?.name ?? user.name,
              type: "user",
            },
          },
          tx,
        );
      }

      if (row && values.email !== undefined)
        await revokeAccountRecoveryTokens(tx, user.id);
      return row ?? null;
    });
    if (updated === "account_held") return c.json({ error: updated }, 409);

    // A role change moves which staff entries apply to this user, so their
    // cached permission set has to go. Only this user's - the roles themselves
    // are untouched, so everyone else's stays warm.
    // A role they were given may be suspended.
    if (changesRoles) await disconnectSuspendedMembers(c, [user.id]);

    for (const { id, roleId } of endedGrants) {
      await c.get("events").emit(roleGrantEndedEvent, {
        grantId: id,
        reason: "revoked",
        restoredRoleId: null,
        roleId,
        userId: user.id,
      });
    }

    if (updated) {
      await new SsoConnectionModel(c).clearSourcesAfterManualEdit({
        fields: (["firstName", "lastName"] as const).filter(
          field => field in personalValues,
        ),
        userId: user.id,
      });

      if (changesRoles) {
        // Both caches, not just the permission one. `resolveStaffPermissions`
        // reads the primary role off the *cached user object*, so recomputing
        // from a stale `roleId` reaches the same answer it just discarded - and
        // a demotion applied here would not take effect for another minute.
        await Promise.all([
          invalidateAllStaffPermissions(c),
          invalidateSessionCacheForUser(c, user.id),
        ]);
      } else {
        await invalidateSessionCacheForUser(c, user.id);
      }

      await c.get("events").emit(userUpdatedEvent, {
        userId: updated.id,
        email: updated.email,
        name: updated.name,
      });

      return c.json(updated, 200);
    }

    // No column change, but roles may still have been reassigned above.
    const [current] = await db
      .select({
        id: core_users.id,
        name: core_users.name,
        email: core_users.email,
        nameCode: core_users.nameCode,
      })
      .from(core_users)
      .where(eq(core_users.id, user.id))
      .limit(1);

    if (changesRoles) {
      // The same pair as above - and this is the likelier path of the two, since
      // a request that changes only roles never reaches the `values` branch.
      await Promise.all([
        invalidateAllStaffPermissions(c),
        invalidateSessionCacheForUser(c, user.id),
      ]);
    }

    await c.get("events").emit(userUpdatedEvent, {
      userId: current.id,
      email: current.email,
      name: current.name,
    });

    return c.json(current, 200);
  },
});
