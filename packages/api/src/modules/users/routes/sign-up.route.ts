import { z } from "zod";

import { buildRoute } from "@/builders";
import { describeError } from "@/lib/error-details";
import {
  CONTENT_FILTERED_ERROR,
  SPAM_SIGN_UP_ERROR,
} from "@/lib/moderation/spam/const";
import {
  isSpamSignUp,
  profileTextRefusal,
} from "@/lib/moderation/spam/profile";
import { assertPasswordSignInEnabled } from "@/lib/password-sign-in";
import { EmailVerificationModel } from "@/models/email-verification";
import { PasswordModel } from "@/models/password";
import { UserModel } from "@/models/user";

import { SessionModel } from "../../../models/session";
import {
  USER_EMAIL_MAX_LENGTH,
  USER_NAME_MAX_LENGTH,
  USER_PASSWORD_MAX_LENGTH,
} from "../lib/credential-limits";

const nameRegex = /^(?!.* {2})[\p{L}\p{N}._@ -]*$/u;

export const zodSignUpSchema = z.object({
  email: z.email().max(USER_EMAIL_MAX_LENGTH).toLowerCase().openapi({
    example: "test@test.com",
  }),
  name: z
    .string()
    .openapi({ example: "test" })
    .min(3)
    .max(USER_NAME_MAX_LENGTH)
    .refine(val => nameRegex.test(val), {
      message: "Invalid name",
    }),
  password: z.string().min(8).max(USER_PASSWORD_MAX_LENGTH).openapi({
    example: "Test123!",
  }),
  newsletter: z.boolean().default(false).optional(),
  /** The UI language the visitor signed up in; their emails use it. */
  language: z.string().max(32).optional().openapi({ example: "en" }),
});

export const signUpRoute = buildRoute({
  route: {
    method: "post",
    description: "Create a new user",
    path: "/sign_up",
    withCaptcha: true,
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: zodSignUpSchema,
          },
        },
      },
    },
    responses: {
      201: {
        content: {
          "application/json": {
            schema: z.object({
              id: z.number(),
              emailVerified: z.boolean(),
              email: z.email(),
            }),
          },
        },
        description:
          "User created. With `emailVerified: false` no session was started and a confirmation link was emailed instead.",
      },
      400: {
        description: "Bad Request",
      },
      409: {
        description: "Email or name already exists",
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
              z.object({ error: z.literal(SPAM_SIGN_UP_ERROR) }),
            ]),
          },
        },
        description:
          "A word filter refused the name, or the spam service called the sign-up spam",
      },
    },
  },
  handler: async c => {
    assertPasswordSignInEnabled(c);
    const { email, name } = c.req.valid("json");
    const refusal = await profileTextRefusal(c, { name }, { userId: null });
    if (refusal) {
      return c.json({ error: CONTENT_FILTERED_ERROR, ...refusal }, 422);
    }
    if (await isSpamSignUp(c, { email, name })) {
      return c.json({ error: SPAM_SIGN_UP_ERROR }, 422);
    }

    const hashedPassword = await new PasswordModel().encryptPassword(
      c.req.valid("json").password,
    );
    const data = await new UserModel().signUp(
      { ...c.req.valid("json"), hashedPassword },
      c,
    );

    if (data.emailVerified) {
      await new SessionModel(c).createSessionByUserId(data.id);
    } else {
      try {
        await new EmailVerificationModel(c).send(data);
      } catch (error) {
        await c
          .get("log")
          .error(
            `Could not send the email confirmation link to user ${data.id}: ${describeError(error)}`,
          );
      }
    }

    return c.json(
      {
        id: data.id,
        emailVerified: data.emailVerified,
        email: data.email,
      },
      201,
    );
  },
});
