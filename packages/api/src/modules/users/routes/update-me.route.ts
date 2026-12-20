import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { core_users } from "@/database/users";
import { userProfileFieldsUpdatedEvent } from "@/events/profile-fields";
import { userUpdatedEvent } from "@/events/users";
import { writeAuditLog } from "@/lib/audit/write";
import { CONTENT_FILTERED_ERROR } from "@/lib/moderation/spam/const";
import { profileTextRefusal } from "@/lib/moderation/spam/profile";
import { resolvePersonalInfoPolicy } from "@/lib/personal-info-policy";
import {
  type ProfileFieldDefinition,
  profileFieldErrorSchema,
  profileFieldsWriteSchema,
} from "@/lib/profile-fields/contract";
import {
  isRequiredForMember,
  memberProfileFieldAccess,
  profileFieldsRevision,
} from "@/lib/profile-fields/policy";
import {
  commitProfileFieldPlan,
  invalidateProfileFieldPages,
  memberProfileFieldFacts,
  profileFieldWordFilterError,
  readProfileFieldDefinitions,
  readStoredProfileFieldValues,
} from "@/lib/profile-fields/service.server";
import {
  planProfileFieldWrite,
  type ProfileFieldWritePlan,
} from "@/lib/profile-fields/write";
import {
  personalInformationChanges,
  USER_FIRST_NAME_MAX_LENGTH,
  USER_HEADLINE_MAX_LENGTH,
  USER_LAST_NAME_MAX_LENGTH,
  USER_PHONE_MAX_LENGTH,
  USER_PHONE_PATTERN,
} from "@/lib/user-personal-information";
import { invalidateSessionCacheForUser } from "@/models/session-revoke";
import { SsoConnectionModel } from "@/models/sso-connection";

const nullableText = (max: number) => z.string().max(max).nullable();

export const zodUpdateMeSchema = z
  .object({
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
        message: "Invalid phone number",
      })
      .nullable()
      .openapi({ example: "+48 600 700 800" }),
    headline: nullableText(USER_HEADLINE_MAX_LENGTH).openapi({
      example: "Team Manager",
    }),
    showRealName: z.boolean().openapi({ example: true }),
    /**
     * Custom profile answers, saved in the same transaction as the fields
     * above. Required custom fields are enforced only when this is sent.
     */
    profileFields: profileFieldsWriteSchema,
  })
  .partial()
  .refine(body => Object.values(body).some(value => value !== undefined), {
    message: "At least one field is required",
  });

export const zodPersonalInformation = z.object({
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  phone: z.string().nullable(),
  headline: z.string().nullable(),
  showRealName: z.boolean(),
});

export const updateMeRoute = buildRoute({
  route: {
    method: "patch",
    description:
      "Update the signed-in user's own personal information and custom profile answers, validated together and saved in one transaction.",
    path: "/me",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: zodUpdateMeSchema,
          },
        },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: zodPersonalInformation,
          },
        },
        description: "Personal information as it now stands",
      },
      401: {
        description: "Not signed in",
      },
      403: {
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
        description:
          "The user's roles do not allow editing personal information",
      },
      409: {
        content: {
          "application/json": {
            schema: z.object({
              error: z.literal("stale_profile_fields"),
              revision: z.string(),
            }),
          },
        },
        description:
          "The custom profile fields changed since the form loaded; nothing was saved. Reload them from `GET /me/profile-fields`",
      },
      422: {
        content: {
          "application/json": {
            schema: z.union([
              z.object({
                error: z.literal(CONTENT_FILTERED_ERROR),
                field: z.string(),
                words: z.array(z.string()),
              }),
              z.object({
                error: z.literal("invalid_profile_fields"),
                fields: z.array(profileFieldErrorSchema),
              }),
            ]),
          },
        },
        description:
          "A word filter refused a name or the headline, or custom answers were refused (each with its field id and code); nothing was saved",
      },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) {
      throw new HTTPException(401, { message: "Unauthorized" });
    }

    const { profileFields, ...personal } = c.req.valid("json");
    const touchesPersonal = Object.values(personal).some(
      value => value !== undefined,
    );
    const policy = await resolvePersonalInfoPolicy(c, user);
    if (touchesPersonal && !policy.canEdit) {
      return c.json(
        { error: "Your role does not allow editing personal information." },
        403,
      );
    }

    const values = personalInformationChanges(personal, policy.fields);
    const refusal = await profileTextRefusal(
      c,
      {
        firstName: values.firstName,
        headline: values.headline,
        lastName: values.lastName,
      },
      { userId: user.id },
    );
    if (refusal) {
      return c.json({ error: CONTENT_FILTERED_ERROR, ...refusal }, 422);
    }

    const db = c.get("db");
    let plan: null | ProfileFieldWritePlan = null;
    if (profileFields) {
      const [definitions, stored, facts] = await Promise.all([
        readProfileFieldDefinitions(db),
        readStoredProfileFieldValues(db, user.id),
        memberProfileFieldFacts(c, user),
      ]);
      const revision = profileFieldsRevision(definitions);
      if (revision !== profileFields.revision) {
        return c.json({ error: "stale_profile_fields", revision }, 409);
      }
      const accessOf = (definition: ProfileFieldDefinition) =>
        memberProfileFieldAccess({
          canEditPersonalInfo: facts.canEditPersonalInfo,
          definition,
          memberRoleIds: facts.roleIds,
        });
      const planned = planProfileFieldWrite({
        canRead: definition => accessOf(definition).mode !== "hidden",
        canWrite: definition => accessOf(definition).mode === "editable",
        definitions,
        isRequired: definition =>
          isRequiredForMember(definition, accessOf(definition)),
        stored,
        write: profileFields,
        writer: "member",
      });
      if (!planned.ok) {
        return c.json(
          { error: "invalid_profile_fields", fields: planned.errors },
          422,
        );
      }
      const filtered = await profileFieldWordFilterError(c, {
        definitions,
        plan: planned.plan,
        userId: user.id,
      });
      if (filtered) {
        return c.json(
          { error: "invalid_profile_fields", fields: [filtered] },
          422,
        );
      }
      plan = planned.plan;
    }

    const columns = {
      firstName: core_users.firstName,
      lastName: core_users.lastName,
      phone: core_users.phone,
      headline: core_users.headline,
      showRealName: core_users.showRealName,
    };

    // One transaction: either every built-in and custom change lands, or none.
    // A body of nothing but fields this install has switched off leaves no
    // built-in change, and `set({})` is a Drizzle error rather than a no-op.
    const updated = await db.transaction(async tx => {
      const [row] =
        Object.keys(values).length === 0
          ? await tx
              .select(columns)
              .from(core_users)
              .where(eq(core_users.id, user.id))
              .limit(1)
          : await tx
              .update(core_users)
              .set(values)
              .where(eq(core_users.id, user.id))
              .returning(columns);
      if (!row) return null;

      if (plan && plan.changedFieldIds.length > 0) {
        await commitProfileFieldPlan(tx, user.id, plan);
        await writeAuditLog(
          c,
          {
            action: "user.profile_fields_updated",
            metadata: { fieldIds: plan.changedFieldIds },
            target: { id: user.id, type: "user" },
          },
          tx,
        );
      }

      return row;
    });

    if (!updated) {
      throw new HTTPException(401, { message: "Unauthorized" });
    }

    if (Object.keys(values).length > 0) {
      await new SsoConnectionModel(c).clearSourcesAfterManualEdit({
        fields: (["firstName", "lastName"] as const).filter(
          field => field in values,
        ),
        userId: user.id,
      });
      await invalidateSessionCacheForUser(c, user.id);
      await c.get("events").emit(userUpdatedEvent, {
        userId: user.id,
        email: user.email,
        name: user.name,
      });
    }
    if (plan && plan.changedFieldIds.length > 0) {
      await invalidateProfileFieldPages(user.id);
      await c.get("events").emit(userProfileFieldsUpdatedEvent, {
        fieldIds: plan.changedFieldIds,
        source: "member",
        userId: user.id,
      });
    }

    return c.json(updated, 200);
  },
});
