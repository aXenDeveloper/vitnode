import { z } from "zod";

export const id = z.int().positive().max(2147483647);
const name = z.string().trim().min(1).max(120);
const copy = z.string().trim().max(4000);
const days = z.int().min(1).max(3650);

export const resourceInput = z.object({
  id: id.optional(),
  name,
  description: copy,
  published: z.boolean(),
});
export const editionInput = z.object({
  resourceId: id,
  name,
  free: z.boolean(),
});
export const grantInput = z.object({
  userId: id,
  editionId: id,
  days,
  updateDays: days.optional(),
  downloadDays: days.optional(),
  activationLimit: z.int().min(1).max(100),
});
export const activationInput = z.object({ grantId: id, label: name });
export const releaseFields = z.object({
  editionId: z
    .string()
    .regex(/^[1-9]\d{0,9}$/)
    .refine(value => id.safeParse(Number(value)).success),
  version: z.string().trim().min(1).max(64),
  changelog: copy,
});
export const maxUploadBytes = 25 * 1024 * 1024;
const timestamp = z.string().nullable();
export const grantView = z.object({
  id,
  editionId: id,
  userId: id,
  source: z.string(),
  activationLimit: z.int(),
  active: z.boolean(),
  revoked: z.boolean(),
  refundPending: z.boolean(),
  useFrom: z.string(),
  downloadFrom: z.string(),
  useUntil: timestamp,
  updatesUntil: timestamp,
  downloadUntil: timestamp,
  activations: z.array(z.object({ id, label: z.string() })),
});
export const releaseView = z.object({
  id,
  version: z.string(),
  changelog: z.string(),
  publishedAt: z.string(),
  withdrawn: z.boolean(),
  canDownload: z.boolean(),
  filename: z.string(),
  size: z.int(),
});
export const editionView = z.object({
  id,
  name: z.string(),
  free: z.boolean(),
  forSale: z.boolean(),
  grants: z.array(grantView),
  releases: z.array(releaseView),
});
export const resourceView = z.object({
  id,
  name: z.string(),
  description: z.string(),
  published: z.boolean(),
  editions: z.array(editionView),
});
/** A single license grant with its current installations. */
export type Grant = z.infer<typeof grantView>;
/** A published version with a download decision for the current member. */
export type Release = z.infer<typeof releaseView>;
/** A free or licensed set of releases under one resource. */
export type Edition = z.infer<typeof editionView>;
/** A catalogue entry, excluding private storage identifiers. */
export type Resource = z.infer<typeof resourceView>;
