import { z } from "@hono/zod-openapi";

import {
  USER_BLOCK_ERROR_CODES,
  USER_BLOCK_LEVELS,
} from "@/lib/user-blocks/const";

/** The level a member picks for another. */
export const zodUserBlockLevel = z.enum(USER_BLOCK_LEVELS).openapi({
  example: "block",
});

/** A member id in the path. */
export const zodBlockedUserIdParam = z
  .string()
  .regex(/^[1-9]\d{0,9}$/)
  .refine(id => Number(id) <= 2_147_483_647)
  .openapi({ example: "87" });

export const zodUserBlockError = z.object({
  error: z.enum(USER_BLOCK_ERROR_CODES),
});

/** What a member's own block lists say; never cached by anyone else. */
export const userBlocksResponseHeaders = {
  "Cache-Control": "private, no-store",
} as const;
