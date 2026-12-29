import { z } from "@hono/zod-openapi";

import { zodContentNode } from "@/blocks/validate";
import { json } from "@/modules/openapi";

export const zodZones = z.record(z.string(), z.array(zodContentNode));

const zodLayoutPayload = z.object({
  pageId: z.string(),
  updatedAt: z.string().nullable(),
  zones: zodZones,
});

export const jsonResponse = (description: string) =>
  json(zodLayoutPayload, description);
