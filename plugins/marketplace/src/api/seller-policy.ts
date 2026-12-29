import { z } from "@hono/zod-openapi";
const teamRole = z.enum(["editor", "finance"]);
const sellerState = z.enum(["pending", "verified", "rejected", "suspended"]);
const listingState = z.enum(["pending", "approved", "rejected", "archived"]);
export type TeamRole = z.infer<typeof teamRole>;
export type SellerState = z.infer<typeof sellerState>;
export type ListingState = z.infer<typeof listingState>;
export type Access = "read" | "edit" | "finance" | "owner";

export const permitted = (role: TeamRole | "owner" | null, ability: Access) =>
  role === "owner" ||
  (role !== null &&
    (ability === "read" ||
      (role === "finance" ? ability === "finance" : ability === "edit")));

const id = z.int().positive().max(2147483647);
const name = z.string().trim().min(1).max(100);
const description = z.string().trim().max(4000);
const note = z.string().trim().max(1000);
const source = z
  .string()
  .max(180)
  .regex(/^[@\w/-]+:[\w-]+:[\w-]+$/);
const optionalRevision = { id: id.optional(), revision: id.optional() };
const consistent = (value: { id?: number; revision?: number }) =>
  !!value.id === !!value.revision;
const profile = { name, description };
const details = {
  ...profile,
  sellerId: id,
  category: name,
  amount: z.int().min(0).max(99999999),
  days: z.int().min(1).max(3650),
};

export const sellerInput = z
  .object({ ...profile, ...optionalRevision })
  .strict()
  .refine(consistent);
export const memberInput = z
  .object({ sellerId: id, userId: id, role: teamRole.or(z.literal("remove")) })
  .strict();
export const verifyInput = z
  .object({ id, revision: id, status: sellerState.exclude(["pending"]), note })
  .strict();
export const listingInput = z
  .object({ ...details, ...optionalRevision })
  .strict()
  .refine(consistent);
export const moderateInput = z
  .object({
    id,
    revision: id,
    status: listingState.exclude(["pending"]),
    note,
    source: source.optional(),
  })
  .strict();
export const archiveInput = z.object({ id, sellerId: id }).strict();
export const idString = z
  .string()
  .regex(/^[1-9]\d{0,9}$/)
  .refine(value => id.safeParse(Number(value)).success);
export const uploadInput = z.object({
  id: idString,
  sellerId: idString,
  version: z.string().trim().min(1).max(64),
  changelog: description,
  file: z.instanceof(File).openapi({ type: "string", format: "binary" }),
});

const publicSeller = z.object({ id, ...profile });
const publicListing = z.object({
  id,
  ...details,
  currency: z.string(),
  source: source.nullable(),
});
const privateSeller = publicSeller.extend({
  ownerId: id,
  status: sellerState,
  note,
  revision: id,
  role: teamRole.or(z.literal("owner")),
});
const privateListing = publicListing.extend({
  productId: id.nullable(),
  status: listingState,
  note,
  revision: id,
  fileName: z.string().nullable(),
  version: z.string().nullable(),
  changelog: description.nullable(),
});
export const directoryView = z.object({
  sellers: z.array(publicSeller),
  listings: z.array(publicListing),
  currency: z.string(),
  signedIn: z.boolean(),
});
export const reviewView = z.object({
  sellers: z.array(privateSeller),
  listings: z.array(privateListing),
  currency: z.string(),
  downloads: z.boolean(),
  configured: z.boolean(),
});
export const dashboardView = reviewView.extend({
  selected: id.nullable(),
  members: z.array(z.object({ userId: id, name: z.string(), role: teamRole })),
});
