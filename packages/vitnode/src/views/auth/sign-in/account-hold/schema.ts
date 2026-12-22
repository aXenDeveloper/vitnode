import { z } from "zod";

const accountOnHoldBodySchema = z.object({
  error: z.literal("account_on_hold"),
});

/** Whether a refused sign-in says the member is right but on hold. */
export const isAccountOnHoldBody = (body: unknown): boolean =>
  accountOnHoldBodySchema.safeParse(body).success;
