import { z } from "@hono/zod-openapi";

import { acceptsNewPassword, PASSWORD_MIN_LENGTH } from "@/lib/password-policy";

import { USER_PASSWORD_MAX_LENGTH } from "./credential-limits";

export const zodNewPassword = z
  .string()
  .min(PASSWORD_MIN_LENGTH)
  .max(USER_PASSWORD_MAX_LENGTH)
  .refine(acceptsNewPassword, "core.auth.sign_up.password.invalid")
  .openapi({ example: "orchard river lantern" });
