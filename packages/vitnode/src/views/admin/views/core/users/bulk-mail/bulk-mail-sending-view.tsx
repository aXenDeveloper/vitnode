import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PauseIcon,
  PlayIcon,
  XCircleIcon,
} from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@/components/date-format";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/ui/frame";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAdminIdentity } from "@/tanstack/admin/identity";
import { TablePendingSkeleton } from "@/tanstack/pending";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { ADMIN_BULK_MAIL_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import type { AdminBulkMail } from "./bulk-mail-query";

import {
  useBulkMailErrorToast,
  useRefreshBulkMails,
} from "./bulk-mail-actions";
import {
  cancelAdminBulkMail,
  pauseAdminBulkMail,
  resumeAdminBulkMail,
} from "./bulk-mail-mutations";
import { adminBulkMailFailuresQueryOptions } from "./bulk-mail-query";
import {
  BulkMailKindBadge,
  BulkMailProgress,
  BulkMailStatusBadge,
  bulkMailSubjectIn,
} from "./bulk-mail-status";

const Controls = ({ mail }: { mail: AdminBulkMail }) => {
  const t = useTranslations("admin.bulk_mail.sending");
  const canSend = useAdminStaffPermission(ADMIN_BULK_MAIL_PERMISSIONS.send);
  const showError = useBulkMailErrorToast();
  const refresh = useRefreshBulkMails();
  const [isToggling, setIsToggling] = React.useState(false);
  if (!canSend || (mail.status !== "sending" && mail.status !== "paused")) {
    return null;
  }

  const paused = mail.status === "paused";

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        isLoading={isToggling}
        onClick={async () => {
          setIsToggling(true);
          const result = paused
            ? await resumeAdminBulkMail(mail.id)
            : await pauseAdminBulkMail(mail.id);
          setIsToggling(false);
          if (isAdminMutationError(result)) {
            showError(result.error);

            return;
          }
          await refresh();
          toast.success(paused ? t("resumed") : t("paused"), {
            description: paused ? t("resumed_desc") : t("paused_desc"),
          });
        }}
        variant="outline"
      >
        {paused ? (
          <PlayIcon aria-hidden="true" />
        ) : (
          <PauseIcon aria-hidden="true" />
        )}
        {paused ? t("resume") : t("pause")}
      </Button>
      <ConfirmActionAlertDialog
        description={t("cancel_desc")}
        onSubmit={async ({ onClose }) => {
          const result = await cancelAdminBulkMail(mail.id);
          if (isAdminMutationError(result)) {
            showError(result.error);

            return;
          }
          await refresh();
          toast.success(t("cancelled"), {
            description: t("cancelled_desc"),
          });
          onClose();
        }}
        textSubmit={t("cancel_submit")}
        title={t("cancel_title")}
      >
        <Button disabled={isToggling} variant="ghost">
          <XCircleIcon aria-hidden="true" />
          {t("cancel")}
        </Button>
      </ConfirmActionAlertDialog>
    </div>
  );
};

const Failures = ({ mail }: { mail: AdminBulkMail }) => {
  const t = useTranslations("admin.bulk_mail.failures");
  const adminUserId = useAdminIdentity();
  const [page, setPage] = React.useState(1);
  const query = useQuery({
    ...adminBulkMailFailuresQueryOptions({ adminUserId, id: mail.id, page }),
    enabled: mail.failedCount > 0,
  });
  if (mail.failedCount === 0) return null;

  const pages = query.data
    ? Math.max(1, Math.ceil(query.data.total / query.data.pageSize))
    : 1;

  return (
    <Frame>
      <FrameHeader>
        <FrameTitle render={<h2 />}>{t("title")}</FrameTitle>
        <FrameDescription>{t("desc")}</FrameDescription>
      </FrameHeader>
      <FramePanel aria-busy={query.isFetching} className="flex flex-col gap-3">
        {query.isPending ? (
          <TablePendingSkeleton />
        ) : query.isError && !query.data ? (
          <p className="text-destructive p-4 text-sm" role="alert">
            {t("error")}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("member")}</TableHead>
                <TableHead>{t("error_column")}</TableHead>
                <TableHead className="hidden sm:table-cell">
                  {t("when")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.data.items.map(item => (
                <TableRow key={item.userId}>
                  <TableCell>
                    {item.user ? (
                      <div className="flex flex-col">
                        <span className="font-medium">{item.user.name}</span>
                        <span className="text-muted-foreground text-xs">
                          {item.user.email}
                        </span>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">
                        {t("deleted_member", { id: item.userId })}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="max-w-96 text-sm break-words whitespace-normal">
                    {item.error}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <DateFormat date={item.createdAt} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {pages > 1 ? (
          <div className="flex justify-end gap-2 p-3">
            <Button
              disabled={page <= 1}
              onClick={() => setPage(current => current - 1)}
              variant="outline"
            >
              <ChevronLeftIcon aria-hidden="true" />
              {t("previous")}
            </Button>
            <Button
              disabled={page >= pages}
              onClick={() => setPage(current => current + 1)}
              variant="outline"
            >
              {t("next")}
              <ChevronRightIcon aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </FramePanel>
    </Frame>
  );
};

/** A mail that is sending or done: progress, pause/resume/cancel, failures. */
export const BulkMailSendingView = ({
  isRefetchError,
  mail,
}: {
  isRefetchError: boolean;
  mail: AdminBulkMail;
}) => {
  const t = useTranslations("admin.bulk_mail.sending");
  const locale = useLocale();

  return (
    <div className="flex flex-col gap-6">
      {isRefetchError ? (
        <Alert variant="warning">
          <AlertDescription>{t("refresh_error")}</AlertDescription>
        </Alert>
      ) : null}

      <Frame>
        <FrameHeader className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <BulkMailStatusBadge status={mail.status} />
            <BulkMailKindBadge kind={mail.kind} />
          </div>
          <FrameTitle render={<h2 />}>
            {bulkMailSubjectIn(mail.subject, locale)}
          </FrameTitle>
          <FrameDescription>
            {mail.startedAt ? (
              <>
                {t("started")} <DateFormat date={mail.startedAt} />
              </>
            ) : null}
            {mail.completedAt ? (
              <>
                {" · "}
                {mail.status === "cancelled"
                  ? t("cancelled_at")
                  : t("finished")}{" "}
                <DateFormat date={mail.completedAt} />
              </>
            ) : null}
          </FrameDescription>
        </FrameHeader>
        <FramePanel className="flex flex-col gap-4 p-4">
          <BulkMailProgress mail={mail} />
          {mail.status === "sending" ? (
            <p className="text-muted-foreground text-sm leading-relaxed">
              {t("sending_note")}
            </p>
          ) : null}
          {mail.kind === "notice" && mail.noticeReason ? (
            <p className="text-sm leading-relaxed">
              <span className="text-muted-foreground">
                {t("notice_reason")}
              </span>{" "}
              {mail.noticeReason}
            </p>
          ) : null}
          <Controls mail={mail} />
        </FramePanel>
      </Frame>

      <Failures mail={mail} />
    </div>
  );
};
