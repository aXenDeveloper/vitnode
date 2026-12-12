import type { BulkMailAudience } from "@vitnode/api/lib/bulk-mail/const";

import {
  isRichTextDocument,
  isRichTextEmpty,
} from "@vitnode/api/content/rich-text/document";
import {
  BULK_MAIL_KINDS,
  BULK_MAIL_LIMITS,
} from "@vitnode/api/lib/bulk-mail/const";
import { z } from "zod";

import { parseDateString, toDateString } from "@/components/ui/calendar-utils";

import type { AdminBulkMailInput } from "./bulk-mail-mutations";
import type { AdminBulkMail } from "./bulk-mail-query";

const documentSchema = z.looseObject({
  content: z.array(z.unknown()).optional(),
  type: z.literal("doc"),
});

const AUDIENCE_DATES = [
  "joinedAfter",
  "joinedBefore",
  "lastSeenAfter",
  "lastSeenBefore",
] as const;

/** A date filter, starting at the saved value as `YYYY-MM-DD`. */
const optionalDate = (iso: string | undefined) => {
  const value = dateFieldOf(iso);

  return value === undefined
    ? z.string().optional()
    : z.string().optional().default(value);
};

/** The editor's schema; flat, so every audience filter is its own field. */
export const bulkMailFormSchema = ({
  mail,
  messages,
}: {
  mail?: AdminBulkMail;
  messages: { noticeReason: string };
}) =>
  z
    .object({
      kind: z.enum(BULK_MAIL_KINDS).default(mail?.kind ?? "newsletter"),
      subject: z
        .array(
          z.object({
            languageCode: z.string(),
            value: z.string().max(BULK_MAIL_LIMITS.subjectMaxLength),
          }),
        )
        .default(mail?.subject ?? []),
      body: z
        .array(z.object({ languageCode: z.string(), value: documentSchema }))
        .default(
          (mail?.body ?? []).map(item => ({
            languageCode: item.languageCode,
            value: { ...item.value },
          })),
        ),
      noticeReason: z
        .string()
        .max(BULK_MAIL_LIMITS.noticeReasonMaxLength)
        .default(mail?.noticeReason ?? ""),
      roleIds: z.array(z.number()).default(mail?.audience.roleIds ?? []),
      languages: z.array(z.string()).default(mail?.audience.languages ?? []),
      joinedAfter: optionalDate(mail?.audience.joinedAfter),
      joinedBefore: optionalDate(mail?.audience.joinedBefore),
      lastSeenAfter: optionalDate(mail?.audience.lastSeenAfter),
      lastSeenBefore: optionalDate(mail?.audience.lastSeenBefore),
      emailVerifiedOnly: z
        .boolean()
        .default(mail?.audience.emailVerifiedOnly ?? true),
    })
    .superRefine((values, ctx) => {
      if (
        values.kind === "notice" &&
        values.noticeReason.trim().length <
          BULK_MAIL_LIMITS.noticeReasonMinLength
      ) {
        ctx.addIssue({
          code: "custom",
          message: messages.noticeReason,
          path: ["noticeReason"],
        });
      }
    });

export type BulkMailFormValues = z.output<
  ReturnType<typeof bulkMailFormSchema>
>;

/** An ISO time from the API as the date picker's `YYYY-MM-DD`. */
function dateFieldOf(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? undefined : toDateString(date);
}

/** A picked `YYYY-MM-DD` as the start of that day in the admin's time zone. */
const isoOfDateField = (value: string | undefined): string | undefined => {
  if (!value) return undefined;
  const date = parseDateString(value);

  return date ? date.toISOString() : undefined;
};

/** The audience filters of the form values, leaving out empty ones. */
export const audienceOfForm = (
  values: Pick<
    BulkMailFormValues,
    | "emailVerifiedOnly"
    | "languages"
    | "roleIds"
    | (typeof AUDIENCE_DATES)[number]
  >,
): BulkMailAudience => {
  const audience: BulkMailAudience = {
    emailVerifiedOnly: values.emailVerifiedOnly,
  };
  if (values.roleIds.length > 0) audience.roleIds = values.roleIds;
  if (values.languages.length > 0) audience.languages = values.languages;
  for (const key of AUDIENCE_DATES) {
    const iso = isoOfDateField(values[key]);
    if (iso) audience[key] = iso;
  }

  return audience;
};

/** Languages with text, as the API stores them. */
export const contentOfForm = (
  values: Pick<BulkMailFormValues, "body" | "subject">,
): Pick<AdminBulkMailInput, "body" | "subject"> => ({
  body: values.body.flatMap(item =>
    isRichTextDocument(item.value) && !isRichTextEmpty(item.value)
      ? [
          {
            languageCode: item.languageCode,
            value: item.value,
          },
        ]
      : [],
  ),
  subject: values.subject.filter(item => item.value.trim() !== ""),
});

/** What `POST`/`PATCH /admin/bulk-mail` takes, from the form values. */
export const inputOfForm = (
  values: BulkMailFormValues,
): AdminBulkMailInput => ({
  ...contentOfForm(values),
  audience: audienceOfForm(values),
  kind: values.kind,
  noticeReason: values.kind === "notice" ? values.noticeReason.trim() : null,
});
