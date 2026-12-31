import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import {
  CONTENT_ACTOR_TYPES,
  CONTENT_REVISION_OPERATIONS,
  CONTENT_TRANSLATION_REVISION_OPERATIONS,
} from "../const";
import { CONTENT_SERIAL_MAX } from "../ids";
import { CONTENT_REVISIONS_MAX_PAGE_SIZE } from "./revisions-model";

export const revisionIdentifier = (c: Context): number => {
  const value = Number(c.req.param("revisionId"));
  if (!Number.isInteger(value) || value <= 0 || value > CONTENT_SERIAL_MAX) {
    throw new HTTPException(400, { message: "Invalid revision identifier." });
  }

  return value;
};

/**
 * The history cursor is a **version**, so both bounds are real constraints:
 * versions start at 1, and a page larger than the cap would let one request
 * pull an entire record's history.
 */
export const revisionQuery = z.object({
  cursor: z.coerce.number().int().positive().max(CONTENT_SERIAL_MAX).optional(),
  first: z.coerce
    .number()
    .int()
    .min(1)
    .max(CONTENT_REVISIONS_MAX_PAGE_SIZE)
    .optional(),
});

// Two operation lists: only a base revision can hide or unhide a record.
const revisionMeta = z.object({
  actorName: z.string().nullable(),
  actorRoleColor: z.string().nullable(),
  actorRolePrefix: z.string().nullable(),
  actorType: z.enum(CONTENT_ACTOR_TYPES),
  actorUserId: z.number().nullable(),
  changedFields: z.array(z.string()),
  createdAt: z.union([z.date(), z.string()]),
  id: z.number(),
  operation: z.enum(CONTENT_REVISION_OPERATIONS),
  restoredFromRevisionId: z.number().nullable(),
  version: z.number(),
});
const translationMeta = revisionMeta.extend({
  operation: z.enum(CONTENT_TRANSLATION_REVISION_OPERATIONS),
});

const pageInfo = z.object({
  /** The last version on this page. Pass it back as `cursor`. */
  endCursor: z.number().nullable(),
  hasNextPage: z.boolean(),
});

export const revisionPage = z.object({
  edges: z.array(revisionMeta),
  pageInfo,
});
export const translationRevisionPage = z.object({
  edges: z.array(translationMeta),
  pageInfo,
});

// Snapshots follow the content type's schema at the time of the write.
const snapshot = z.object({}).loose();
export const revisionDetailSchema = revisionMeta.extend({ snapshot });
export const translationRevisionDetailSchema = translationMeta.extend({
  locale: z.string(),
  snapshot,
});
