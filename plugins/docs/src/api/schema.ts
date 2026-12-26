import { z } from "@hono/zod-openapi";
import { zodRichTextDocument } from "@vitnode/api/content";

export const locale = z
  .string()
  .trim()
  .min(2)
  .max(35)
  .regex(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i);
export const localeQuery = z.object({ locale: locale.optional() });

// Dots, empty segments, escaped separators and reserved delivery endpoints
// cannot be canonical paths. The index of a folder lives at the folder URL.
export const pagePath = z
  .string()
  .max(512)
  .regex(/^(?:[\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*)?$/u)
  .refine(
    path =>
      !/^(?:search|page-tree|search-data)(?:\/|$)|(?:^|\/)index$/i.test(path),
  );

const link = z
  .string()
  .trim()
  .max(2048)
  .refine(
    value =>
      value === "" ||
      (/^(?:https?:\/\/[^/]|\/(?!\/))/i.test(value) &&
        !/[\\\s]/.test(value) &&
        URL.canParse(value, "https://example.com")),
  );

export const mutation = z.object({
  id: z.int().positive(),
  version: z.int().positive(),
});
const position = z.int().min(0).max(2_147_483_647);
export const reorder = z.object({
  items: z.array(mutation.extend({ position })).min(1).max(250),
});

export const metadata = z.object({
  id: z.int().positive(),
  updatedAt: z.string(),
  title: z.string().trim().min(1).max(255),
  path: pagePath,
  locale,
  description: z.string().max(500),
  icon: z
    .string()
    .max(64)
    .regex(/^[a-zA-Z0-9_-]*$/),
  position,
  kind: z.enum(["page", "folder", "separator", "link"]),
  href: link,
});

export const detail = metadata.extend({ content: zodRichTextDocument });
export const adminItem = detail.extend({
  status: z.enum(["draft", "published", "changed"]),
  version: z.int().positive(),
});
export const save = detail
  .omit({ id: true, updatedAt: true })
  .extend(mutation.partial().shape)
  .refine(input => (input.id === undefined) === (input.version === undefined))
  .refine(input => input.kind !== "link" || input.href.length > 0)
  .refine(input => input.path !== "" || input.kind === "page");
export const redirects = z.record(z.string(), z.string());
export const sourceDetails = z.object({
  source: z.enum(["admin", "files", "hybrid"]),
  manifest: z.object({
    version: z.string(),
    paths: z.array(z.string()),
    folders: z.array(z.string()),
    closedFolders: z.array(z.string()),
  }),
});
