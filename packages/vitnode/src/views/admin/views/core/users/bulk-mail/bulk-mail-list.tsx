import {
  ArrowClockwiseIcon,
  CaretLeftIcon,
  CaretRightIcon,
  EnvelopeIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useLocale, useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import type { AdminBulkMailPage } from "./bulk-mail-query";

import {
  BulkMailKindBadge,
  BulkMailProgress,
  BulkMailStatusBadge,
  bulkMailSubjectIn,
} from "./bulk-mail-status";

export const BULK_MAIL_LIST_HREF = "/admin/core/users/bulk-mail";

export const bulkMailHref = (id: number) => `${BULK_MAIL_LIST_HREF}/${id}`;

export const BulkMailListLoadError = ({
  isRetrying,
  onRetry,
}: {
  isRetrying: boolean;
  onRetry: () => void;
}) => {
  const t = useTranslations("admin.bulk_mail.load_error");
  const tErrors = useTranslations("core.global.errors");

  return (
    <Empty className="border" role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <EnvelopeIcon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{t("desc")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button isLoading={isRetrying} onClick={onRetry} variant="outline">
          <ArrowClockwiseIcon aria-hidden="true" />
          {tErrors("try_again")}
        </Button>
      </EmptyContent>
    </Empty>
  );
};

const MailDate = ({ mail }: { mail: AdminBulkMailPage["items"][number] }) => {
  const t = useTranslations("admin.bulk_mail.list");
  const at =
    mail.completedAt ?? mail.startedAt ?? mail.scheduledAt ?? mail.createdAt;
  let label: "completed" | "created" | "scheduled" | "started" = "created";
  if (mail.completedAt) label = "completed";
  else if (mail.startedAt) label = "started";
  else if (mail.scheduledAt) label = "scheduled";

  return (
    <span className="text-muted-foreground text-sm">
      {t(`date.${label}`)} <DateFormat date={at} />
    </span>
  );
};

export const BulkMailList = ({
  data,
  isFetching,
  onPage,
}: {
  data: AdminBulkMailPage;
  isFetching: boolean;
  onPage: (page: number) => void;
}) => {
  const t = useTranslations("admin.bulk_mail.list");
  const locale = useLocale();
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  if (data.total === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <EnvelopeIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>{t("empty.title")}</EmptyTitle>
          <EmptyDescription>{t("empty.desc")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div aria-busy={isFetching} className="flex flex-col gap-4">
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("columns.subject")}</TableHead>
              <TableHead>{t("columns.status")}</TableHead>
              <TableHead className="hidden md:table-cell">
                {t("columns.progress")}
              </TableHead>
              <TableHead className="hidden sm:table-cell">
                {t("columns.date")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.map(mail => (
              <TableRow key={mail.id}>
                <TableCell className="max-w-80">
                  <div className="flex flex-col gap-1">
                    <Link
                      className="truncate font-medium underline-offset-4 hover:underline"
                      to={bulkMailHref(mail.id)}
                    >
                      {bulkMailSubjectIn(mail.subject, locale) ??
                        t("no_subject")}
                    </Link>
                    <span>
                      <BulkMailKindBadge kind={mail.kind} />
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <BulkMailStatusBadge status={mail.status} />
                </TableCell>
                <TableCell className="hidden min-w-40 md:table-cell">
                  <BulkMailProgress mail={mail} />
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  <MailDate mail={mail} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {pages > 1 ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground text-sm">
            {t("page", { page: data.page, pages })}
          </span>
          <div className="flex gap-2">
            <Button
              disabled={data.page <= 1}
              onClick={() => {
                onPage(data.page - 1);
              }}
              variant="outline"
            >
              <CaretLeftIcon aria-hidden="true" />
              {t("previous")}
            </Button>
            <Button
              disabled={data.page >= pages}
              onClick={() => {
                onPage(data.page + 1);
              }}
              variant="outline"
            >
              {t("next")}
              <CaretRightIcon aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
