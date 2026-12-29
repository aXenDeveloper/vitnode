import type { Context } from "hono";

import { ContentTagError } from "@/content/tags/server/vocabulary";

/** Answers a refused vocabulary change with its status and `code`, or rethrows. */
export const tagErrorResponse = (c: Context, error: unknown) => {
  if (!(error instanceof ContentTagError)) throw error;

  return c.json({ code: error.code, message: error.message }, error.status);
};
