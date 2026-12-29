import { z } from "zod";

import { buildRoute } from "@/builders";
import { legalTermsAcceptedEvent } from "@/events/legal";
import { describeError } from "@/lib/error-details";
import {
  LEGAL_ERROR_CODES,
  zodTermsAcceptanceRequiredError,
} from "@/lib/legal";
import {
  acceptTermsVersion,
  TermsVersionSupersededError,
  throwTermsSuperseded,
} from "@/lib/legal-accept.server";
import { loadLegalSnapshot } from "@/lib/legal.server";
import { CONTENT_FILTERED_ERROR } from "@/lib/moderation/spam/const";
import { profileTextRefusal } from "@/lib/moderation/spam/profile";
import { assertNotBanned } from "@/lib/moderation/ban-list.server";
import { assertPasswordSignInEnabled } from "@/lib/password-sign-in";
import { EmailVerificationModel } from "@/models/email-verification";
import { PasswordModel } from "@/models/password";
import { UserModel } from "@/models/user";
import { completeSignIn } from "@/models/user/complete-sign-in";
import { json, jsonBody } from "@/modules/openapi";
import { zodNewPassword } from "@/modules/users/lib/new-password";

import {
  USER_EMAIL_MAX_LENGTH,
  USER_NAME_MAX_LENGTH,
  USER_NAME_PATTERN,
} from "../lib/credential-limits";

export const zodSignUpSchema = z.object({
  email: z.email().max(USER_EMAIL_MAX_LENGTH).toLowerCase().openapi({
    example: "test@test.com",
  }),
  name: z
    .string()
    .openapi({ example: "test" })
    .min(3)
    .max(USER_NAME_MAX_LENGTH)
    .refine(val => USER_NAME_PATTERN.test(val), {
      message: "Invalid name",
    }),
  password: zodNewPassword,
  newsletter: z.boolean().default(false).optional(),
  /** The UI language the visitor signed up in; their emails use it. */
  language: z.string().max(32).optional().openapi({ example: "en" }),
  /**
   * The Terms of Service version the form displayed and the member
   * explicitly accepted. Required while a Terms version is effective; the
   * API checks it is still the effective one and records the acceptance in
   * the account's transaction. Ignored while no Terms version is effective.
   */
  terms: z
    .object({
      accepted: z.literal(true),
      languageCode: z.string().min(1).max(20),
      version: z.number().int().min(1),
    })
    .optional(),
});

export const signUpRoute = buildRoute({
  termsAcceptance: "exempt",
  route: {
    method: "post",
    description: "Create a new user",
    path: "/sign_up",
    withCaptcha: true,
    request: {
      body: jsonBody(zodSignUpSchema),
    },
    responses: {
      201: json(
        z.object({
          id: z.number(),
          emailVerified: z.boolean(),
          email: z.email(),
        }),
        "User created. With `emailVerified: false` no session was started and a confirmation link was emailed instead.",
      ),
      400: {
        description: "Bad Request",
      },
      403: {
        content: {
          "application/json": {
            schema: z.object({ error: z.literal("banned") }),
          },
        },
        description:
          "Password sign-up is disabled (no body), or the email address, its domain or the client IP is on the ban list",
      },
      403: json(
        zodTermsAcceptanceRequiredError,
        "A Terms of Service version is effective and the request did not accept it",
      ),
      409: {
        description:
          "Email or name already exists, or `TERMS_VERSION_SUPERSEDED`: the accepted Terms version is no longer the effective one (show the new text and ask again)",
      },
      422: json(
        z.object({
          error: z.literal(CONTENT_FILTERED_ERROR),
          field: z.string(),
          words: z.array(z.string()),
        }),
        "A word filter refused the name",
      ),
    },
  },
  handler: async c => {
    assertPasswordSignInEnabled(c);
    await assertNotBanned(c, {
      email: c.req.valid("json").email,
      stage: "sign_up",
    });
    const { name } = c.req.valid("json");
    const refusal = await profileTextRefusal(c, { name }, { userId: null });
    if (refusal) {
      return c.json({ error: CONTENT_FILTERED_ERROR, ...refusal }, 422);
    }

    const hashedPassword = await new PasswordModel().encryptPassword(
      c.req.valid("json").password,
    );
    const { terms, ...input } = c.req.valid("json");
    // A cheap early answer for a form that showed no Terms; the authoritative
    // check runs under the Terms lock in the account's transaction.
    const snapshot = await loadLegalSnapshot(c);
    if (snapshot.terms.effective && !terms) {
      return c.json(
        {
          code: LEGAL_ERROR_CODES.termsAcceptanceRequired,
          effectiveVersion: snapshot.terms.effective.version,
        },
        403,
      );
    }
    let accepted: Awaited<ReturnType<typeof acceptTermsVersion>> | undefined;
    let data: Awaited<ReturnType<UserModel["signUp"]>>;
    try {
      data = await new UserModel().signUp(
        {
          ...input,
          hashedPassword,
          inTransaction:
            snapshot.terms.effective && terms
              ? async (tx, user) => {
                  accepted = await acceptTermsVersion(tx, {
                    languageCode: terms.languageCode,
                    source: "sign_up",
                    userId: user.id,
                    version: terms.version,
                  });
                }
              : undefined,
        },
        c,
      );
    } catch (error) {
      if (error instanceof TermsVersionSupersededError) {
        return throwTermsSuperseded(error);
      }
      throw error;
    }
    if (accepted) {
      await c.get("events").emit(legalTermsAcceptedEvent, {
        languageCode: accepted.languageCode,
        source: "sign_up",
        userId: data.id,
        version: accepted.version,
        versionId: accepted.versionId,
      });
    }

    if (data.emailVerified) {
      await completeSignIn(c, {
        admin: false,
        method: "sign_up",
        userId: data.id,
      });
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
