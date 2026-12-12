import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { core_users } from "@/database/users";
import { userUpdatedEvent } from "@/events/users";
import { CONTENT_FILTERED_ERROR } from "@/lib/moderation/spam/const";
import { profileTextRefusal } from "@/lib/moderation/spam/profile";
import { resolvePersonalInfoPolicy } from "@/lib/personal-info-policy";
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
    description: "Update the signed-in user's own personal information.",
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
      422: {
        content: {
          "application/json": {
            schema: z.object({
              error: z.literal(CONTENT_FILTERED_ERROR),
              field: z.string(),
              words: z.array(z.string()),
            }),
          },
        },
        description: "A word filter refused a name or the headline",
      },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) {
      throw new HTTPException(401, { message: "Unauthorized" });
    }

    const policy = await resolvePersonalInfoPolicy(c, user);
    if (!policy.canEdit) {
      return c.json(
        { error: "Your role does not allow editing personal information." },
        403,
      );
    }

    const values = personalInformationChanges(
      c.req.valid("json"),
      policy.fields,
    );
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
    const columns = {
      firstName: core_users.firstName,
      lastName: core_users.lastName,
      phone: core_users.phone,
      headline: core_users.headline,
      showRealName: core_users.showRealName,
    };

    // A body of nothing but fields this install has switched off leaves nothing
    // to write, and `set({})` is a Drizzle error rather than a no-op. Answer
    // with the row as it stands: the caller asked for a change that does not
    // apply here, which is not a failure on their part.
    if (Object.keys(values).length === 0) {
      const [current] = await c
        .get("db")
        .select(columns)
        .from(core_users)
        .where(eq(core_users.id, user.id))
        .limit(1);

      if (!current) {
        throw new HTTPException(401, { message: "Unauthorized" });
      }

      return c.json(current, 200);
    }

    const [updated] = await c
      .get("db")
      .update(core_users)
      .set(values)
      .where(eq(core_users.id, user.id))
      .returning(columns);

    if (!updated) {
      throw new HTTPException(401, { message: "Unauthorized" });
    }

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

    return c.json(updated, 200);
  },
});
