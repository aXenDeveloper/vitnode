import { z } from "zod";

/** Shared per-forum limit, including long replies. */
export const REPLY_TEMPLATE_LIMIT = 32;
export const REPLY_TEMPLATE_TITLE_MAX = 80;
export const REPLY_TEMPLATE_BODY_MAX = 2000;

const plainText = (limit: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(limit)
    .refine(value => !value.includes("\0"));

const fields = z.object({
  title: plainText(REPLY_TEMPLATE_TITLE_MAX),
  body: plainText(REPLY_TEMPLATE_BODY_MAX),
});
const id = z.uuid();
export const zodReplyTemplate = fields.extend({ id });
export type ReplyTemplate = z.infer<typeof zodReplyTemplate>;

export const zodReplyTemplates = z.object({
  items: z.array(zodReplyTemplate).max(REPLY_TEMPLATE_LIMIT),
  version: z.number().int().nonnegative(),
  canManage: z.boolean(),
});

export const zodReplyTemplateChange = z.discriminatedUnion("action", [
  fields.extend({ action: z.literal("create") }),
  zodReplyTemplate.extend({ action: z.literal("update") }),
  z.object({ action: z.literal("delete"), id }),
]);
export type ReplyTemplateChange = z.infer<typeof zodReplyTemplateChange>;
