import { z } from "@hono/zod-openapi";

import { createRichTextDocumentSchema } from "@/content/rich-text/document";
import {
  BULK_MAIL_KINDS,
  BULK_MAIL_LIMITS,
  BULK_MAIL_STATUSES,
  zodBulkMailAudience,
} from "@/lib/bulk-mail/const";

export const bulkMailIdParams = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 12 }),
});

const languageCode = z.string().min(1).max(32);

export const bulkMailSubjectSchema = z
  .array(
    z.object({
      languageCode,
      value: z.string().trim().max(BULK_MAIL_LIMITS.subjectMaxLength),
    }),
  )
  .max(100);

export const bulkMailBodySchema = z
  .array(
    z.object({
      languageCode,
      value: createRichTextDocumentSchema({
        maxBytes: BULK_MAIL_LIMITS.bodyMaxBytes,
      }),
    }),
  )
  .max(100);

const noticeReasonSchema = z
  .string()
  .trim()
  .max(BULK_MAIL_LIMITS.noticeReasonMaxLength)
  .nullable();

/** The editable part of a mail: what the editor page saves. */
export const bulkMailInputSchema = z.object({
  kind: z.enum(BULK_MAIL_KINDS),
  subject: bulkMailSubjectSchema,
  body: bulkMailBodySchema,
  audience: zodBulkMailAudience,
  /** Required for a notice: why it must reach members who opted out. */
  noticeReason: noticeReasonSchema.optional(),
});

export type BulkMailInput = z.infer<typeof bulkMailInputSchema>;

/** The content and audience a preview or an audience count is computed for. */
export const bulkMailPreviewSchema = z.object({
  kind: z.enum(BULK_MAIL_KINDS),
  subject: bulkMailSubjectSchema,
  body: bulkMailBodySchema,
  languageCode,
});

const personSchema = z.object({
  id: z.number(),
  name: z.string(),
  nameCode: z.string(),
});

/** A mail in the list. */
export const bulkMailSummarySchema = z.object({
  id: z.number(),
  kind: z.enum(BULK_MAIL_KINDS),
  status: z.enum(BULK_MAIL_STATUSES),
  subject: bulkMailSubjectSchema,
  scheduledAt: z.date().nullable(),
  startedAt: z.date().nullable(),
  completedAt: z.date().nullable(),
  totalRecipients: z.number().nullable(),
  sentCount: z.number(),
  failedCount: z.number(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

/** One mail with everything the editor and the sending view show. */
export const bulkMailDetailSchema = bulkMailSummarySchema.extend({
  body: bulkMailBodySchema,
  audience: zodBulkMailAudience,
  noticeReason: z.string().nullable(),
  createdBy: personSchema.nullable(),
  /** The roles of `audience.roleIds`, named, for the role picker. */
  audienceRoles: z.array(
    z.object({
      color: z.string().nullable(),
      id: z.number(),
      name: z.array(z.object({ languageCode: z.string(), name: z.string() })),
    }),
  ),
});

export const bulkMailFailureSchema = z.object({
  user: personSchema.extend({ email: z.string() }).nullable(),
  userId: z.number(),
  error: z.string(),
  createdAt: z.date(),
});

export const bulkMailErrorSchema = z.object({
  /**
   * An i18n-friendly code: `not_found`, `not_editable`, `notice_reason_required`,
   * `content_required`, `invalid_status`, `schedule_in_past`, `no_recipients`,
   * `email_not_configured`, `delivery_failed`.
   */
  error: z.string(),
});

export const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});
