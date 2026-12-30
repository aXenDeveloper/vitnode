import { z } from "@hono/zod-openapi";

const id = z.coerce.number().int().positive();

/** Path parameters shared by routes. */
export const zodIdParam = z.object({ id });
export const zodIdUserParams = z.object({ id, userId: id });
