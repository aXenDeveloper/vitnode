import type { BulkMailStatus } from "@vitnode/api/lib/bulk-mail/const";

import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";

import type { AdminBulkMailSummary } from "./bulk-mail-query";

const STATUS_VARIANT: Record<
  BulkMailStatus,
  "destructive" | "outline" | "secondary" | "success" | "warning"
> = {
  cancelled: "destructive",
  draft: "outline",
  paused: "warning",
  scheduled: "secondary",
  sending: "secondary",
  sent: "success",
};

export const BulkMailStatusBadge = ({ status }: { status: BulkMailStatus }) => {
  const t = useTranslations("admin.bulk_mail.status");

  return <Badge variant={STATUS_VARIANT[status]}>{t(status)}</Badge>;
};

export const BulkMailKindBadge = ({
  kind,
}: {
  kind: AdminBulkMailSummary["kind"];
}) => {
  const t = useTranslations("admin.bulk_mail.kind");

  return (
    <Badge variant={kind === "notice" ? "warning" : "outline"}>{t(kind)}</Badge>
  );
};

/** `sent / total` as a bar; nothing before sending started. */
export const BulkMailProgress = ({
  mail,
}: {
  mail: Pick<
    AdminBulkMailSummary,
    "failedCount" | "sentCount" | "totalRecipients"
  >;
}) => {
  const t = useTranslations("admin.bulk_mail.progress");
  if (mail.totalRecipients === null) return null;

  const done = mail.sentCount + mail.failedCount;
  const total = Math.max(mail.totalRecipients, done, 1);

  return (
    <Progress
      aria-label={t("label")}
      className="min-w-32"
      max={total}
      value={done}
    >
      <span className="text-muted-foreground text-xs tabular-nums">
        {t("count", { sent: mail.sentCount, total: mail.totalRecipients })}
        {mail.failedCount > 0
          ? ` · ${t("failed", { count: mail.failedCount })}`
          : null}
      </span>
    </Progress>
  );
};

/** A mail's subject in the admin's language, else the first one written. */
export const bulkMailSubjectIn = (
  subject: AdminBulkMailSummary["subject"],
  locale: string,
): null | string =>
  subject.find(item => item.languageCode === locale)?.value ??
  subject[0]?.value ??
  null;
