import { z } from "zod";
export const settingsSchema = z.object({
  name: z.string().trim().min(1).max(100),
  currency: z.enum(["PLN", "EUR", "USD", "GBP"]),
  timezone: z
    .string()
    .trim()
    .max(80)
    .refine(zone => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
        return !!zone;
      } catch {
        return false;
      }
    }),
  enabled: z.boolean(),
});
const label = z.string().trim().min(1).max(100);
export const variantSchema = z.object({
  name: label,
  summary: z.string().trim().max(320).optional(),
  days: z.int().min(1).max(3650),
  amount: z.int().min(0).max(99999999).nullable(),
});
export const productSchema = z.object({
  name: label,
  category: label,
  source: z
    .string()
    .max(180)
    .regex(/^[@\w/-]+:[\w-]+:[\w-]+$/),
  status: z.enum(["draft", "active", "archived"]),
  variants: z
    .array(variantSchema)
    .min(1)
    .max(25)
    .refine(rows => new Set(rows.map(r => r.name)).size === rows.length),
});
export const editSchema = productSchema.extend({
  revision: z.int().nonnegative(),
});
export const productView = editSchema.extend({
  id: z.int(),
  currency: z.string(),
});
export type Product = z.infer<typeof productView>;
export const effective = (product: Product, enabled: boolean) =>
  enabled && product.status === "active"
    ? product.variants.filter(v => v.amount !== null)
    : [];
export const selection = z.object({
  productId: z.int().positive(),
  revision: z.int().positive(),
  variant: label,
});
export const acceptance = selection.extend({ key: z.uuid() }).strict();
export const quoteSchema = selection.extend({
  name: label,
  days: z.int(),
  source: z.string(),
  version: z.literal(1),
  quantity: z.literal(1),
  seller: z.string(),
  sellerName: z.string().optional(),
  store: z.string(),
  channel: z.string(),
  amount: z.int().nonnegative(),
  currency: z.string(),
});
export type Quote = z.infer<typeof quoteSchema>;
export const orderView = z.object({
  id: z.uuid(),
  item: quoteSchema,
  created: z.string(),
  state: z.enum(["waiting", "free", "paid"]),
});
/** Only fulfillment workers and authorized staff need internal references. */
export const memberQuote = quoteSchema.omit({
  source: true,
  seller: true,
  channel: true,
});
export const memberOrder = orderView.extend({ item: memberQuote });
export type MemberQuote = z.infer<typeof memberQuote>;
export const matches = (a: MemberQuote, b: z.infer<typeof selection>) =>
  a.productId === b.productId &&
  a.revision === b.revision &&
  a.variant === b.variant;
