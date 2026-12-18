import { z } from "@hono/zod-openapi";

// A role reference resolved for the `RoleFormat` component (it picks the active
// locale from the translated names on the frontend).
export const roleReferenceSchema = z.object({
  id: z.number(),
  color: z.string().nullable(),
  prefix: z.string().nullable(),
  name: z.array(
    z.object({
      name: z.string(),
      languageCode: z.string(),
    }),
  ),
});
