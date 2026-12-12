import type { Context } from "hono";
import type { z } from "zod";

import { eq, inArray } from "drizzle-orm";

import type { AuditTarget } from "@/lib/audit/const";
import type { BulkMailRow } from "@/modules/bulk-mail/lib/sending";

import { isRichTextEmpty } from "@/content/rich-text/document";
import { core_bulk_mails } from "@/database/bulk-mail";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import { multiLangAuditLabel } from "@/lib/audit/labels";
import { BULK_MAIL_LIMITS } from "@/lib/bulk-mail/const";
import { resolveRoleNames } from "@/lib/resolve-role-names";

import type {
  bulkMailDetailSchema,
  BulkMailInput,
  bulkMailSummarySchema,
} from "../bulk-mail.schema";

type Summary = z.infer<typeof bulkMailSummarySchema>;
type Detail = z.infer<typeof bulkMailDetailSchema>;

export const toBulkMailSummary = (row: BulkMailRow): Summary => ({
  completedAt: row.completedAt,
  createdAt: row.createdAt,
  failedCount: row.failedCount,
  id: row.id,
  kind: row.kind,
  scheduledAt: row.scheduledAt,
  sentCount: row.sentCount,
  startedAt: row.startedAt,
  status: row.status,
  subject: row.subject,
  totalRecipients: row.totalRecipients,
  updatedAt: row.updatedAt,
});

/** One mail as the editor reads it, or `null`. */
export const loadBulkMailDetail = async (
  c: Context,
  id: number,
): Promise<Detail | null> => {
  const [row] = await c
    .get("db")
    .select({
      mail: core_bulk_mails,
      creator: {
        id: core_users.id,
        name: core_users.name,
        nameCode: core_users.nameCode,
      },
    })
    .from(core_bulk_mails)
    .leftJoin(core_users, eq(core_users.id, core_bulk_mails.createdById))
    .where(eq(core_bulk_mails.id, id))
    .limit(1);
  if (!row) return null;

  const roleIds = row.mail.audience.roleIds ?? [];
  const roles: { color: null | string; id: number }[] =
    roleIds.length === 0
      ? []
      : await c
          .get("db")
          .select({ color: core_roles.color, id: core_roles.id })
          .from(core_roles)
          .where(inArray(core_roles.id, roleIds));
  const names = await resolveRoleNames(c, roleIds);

  return {
    ...toBulkMailSummary(row.mail),
    audienceRoles: roles.map(role => ({
      color: role.color,
      id: role.id,
      name: names.get(role.id) ?? [],
    })),
    audience: row.mail.audience,
    body: row.mail.body,
    createdBy: row.creator,
    noticeReason: row.mail.noticeReason,
  };
};

/** The audit target of a mail, labelled with its subject. */
export const bulkMailAuditTarget = (
  c: Context,
  mail: Pick<BulkMailRow, "id" | "subject">,
): AuditTarget => ({
  id: mail.id,
  label:
    multiLangAuditLabel(mail.subject, c.get("core").i18n.defaultLocale) ??
    `#${mail.id}`,
  type: "bulk_mail",
});

/** Drops languages left empty in the editor. */
export const filledBulkMailContent = ({
  body,
  subject,
}: Pick<BulkMailInput, "body" | "subject">): Pick<
  BulkMailInput,
  "body" | "subject"
> => ({
  body: body.filter(item => !isRichTextEmpty(item.value)),
  subject: subject.filter(item => item.value.trim() !== ""),
});

/** Why a mail cannot be saved as written, as an error code, or `null`. */
export const bulkMailSaveError = (
  mail: Pick<BulkMailInput, "kind" | "noticeReason">,
): null | string => {
  if (
    mail.kind === "notice" &&
    (mail.noticeReason ?? "").trim().length <
      BULK_MAIL_LIMITS.noticeReasonMinLength
  ) {
    return "notice_reason_required";
  }

  return null;
};

/**
 * Why a mail cannot be sent yet, or `null`: it needs at least one language
 * with both a subject and a message.
 */
export const bulkMailSendError = (
  mail: Pick<BulkMailInput, "body" | "kind" | "noticeReason" | "subject">,
): null | string => {
  const saveError = bulkMailSaveError(mail);
  if (saveError) return saveError;

  const withBody = new Set(
    mail.body
      .filter(item => !isRichTextEmpty(item.value))
      .map(item => item.languageCode),
  );
  const complete = mail.subject.some(
    item => item.value.trim() !== "" && withBody.has(item.languageCode),
  );

  return complete ? null : "content_required";
};
