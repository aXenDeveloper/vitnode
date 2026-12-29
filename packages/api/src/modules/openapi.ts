import { z } from "@hono/zod-openapi";

/** A JSON entry of a route's OpenAPI `responses`. */
export const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});

/** A required JSON request body. */
export const jsonBody = <T extends z.ZodType>(schema: T) => ({
  content: { "application/json": { schema } },
  required: true,
});

/** A required multipart request body with one `file`. */
export const fileBody = {
  content: {
    "multipart/form-data": {
      schema: z.object({
        file: z.instanceof(File).openapi({ format: "binary", type: "string" }),
      }),
    },
  },
  required: true,
};
