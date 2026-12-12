import { z } from "zod";

/**
 * `newsletter` goes only to members who opted in; `notice` goes to every
 * matching member, for things they must know (terms change, security
 * incident), and needs its own permission and a reason.
 */
export const BULK_MAIL_KINDS = ["newsletter", "notice"] as const;

export type BulkMailKind = (typeof BULK_MAIL_KINDS)[number];

export const BULK_MAIL_STATUSES = [
  "draft",
  "scheduled",
  "sending",
  "paused",
  "sent",
  "cancelled",
] as const;

export type BulkMailStatus = (typeof BULK_MAIL_STATUSES)[number];

/** Statuses whose content and audience can still be edited. */
export const BULK_MAIL_EDITABLE_STATUSES: readonly BulkMailStatus[] = [
  "draft",
  "scheduled",
];

export const BULK_MAIL_LIMITS = {
  /** Recipients handed to the provider by one batch task. */
  batchSize: 200,
  bodyMaxBytes: 512 * 1024,
  /** `email.bulkMail.perMinute` when the API config sets none. */
  defaultPerMinute: 300,
  failuresPageSize: 50,
  listPageSize: 25,
  maxPerMinute: 10_000,
  noticeReasonMaxLength: 1000,
  noticeReasonMinLength: 10,
  subjectMaxLength: 200,
} as const;

/**
 * The only personalization: fixed `{key}` placeholders replaced as plain text
 * after the message is rendered - never a template language.
 */
export const BULK_MAIL_PLACEHOLDER_KEYS = [
  "name",
  "nameCode",
  "siteName",
  "unsubscribeUrl",
] as const;

const isoDate = z.iso.datetime({ offset: true });

/**
 * Who receives a mail. Every filter is optional and they are combined with
 * AND. Unverified emails (unless `emailVerifiedOnly` is `false`), suspended
 * members and accounts pending deletion are always left out, and so are
 * members without the newsletter opt-in for a `newsletter`.
 */
export const zodBulkMailAudience = z.object({
  /** Members holding one of these roles, primary or secondary. */
  roleIds: z.array(z.number().int().positive()).max(100).optional(),
  /** Members whose language is one of these codes. */
  languages: z.array(z.string().min(1).max(32)).max(100).optional(),
  joinedAfter: isoDate.optional(),
  joinedBefore: isoDate.optional(),
  /** "Active in the last 90 days". */
  lastSeenAfter: isoDate.optional(),
  /** A win-back mail. */
  lastSeenBefore: isoDate.optional(),
  /** Defaults to `true`. */
  emailVerifiedOnly: z.boolean().optional(),
});

export type BulkMailAudience = z.infer<typeof zodBulkMailAudience>;

/** Queue dedupe key of the batch that continues after `cursorUserId`. */
export const bulkMailBatchDedupeKey = (mailId: number, cursorUserId: number) =>
  `bulk-mail:${mailId}:${cursorUserId}`;

/** Provider idempotency key of one recipient's copy of a mail. */
export const bulkMailIdempotencyKey = (mailId: number, userId: number) =>
  `bulk:${mailId}:${userId}`;
