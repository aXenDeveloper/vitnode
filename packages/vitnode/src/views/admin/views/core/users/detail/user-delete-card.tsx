import {
  ArrowClockwiseIcon,
  ProhibitIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { DangerZone, DangerZoneItem } from "@/components/danger-zone";
import { DateFormat } from "@/components/date-format";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { AuthCard } from "@/views/auth/auth-card";
import { AuthDialogHeader } from "@/views/auth/auth-dialog-header";

import type { AdminMutationResult } from "../../shared/admin-mutation";
import type { DeleteAdminUserResult } from "../deletions/deletions-mutations";
import type { AdminUserDetail } from "./user-query";

import {
  isAdminConfirmationCancelled,
  isAdminMutationError,
} from "../../shared/admin-mutation";

const UserDeleteForm = React.lazy(async () =>
  import("./user-delete-form").then(module => ({
    default: module.UserDeleteForm,
  })),
);

export interface UserDeleteCardProps {
  onDelete: (args: {
    immediately: boolean;
  }) => Promise<AdminMutationResult<DeleteAdminUserResult>>;
  /** Runs after an account was erased - leave the page, it no longer exists. */
  onErased: () => Promise<void> | void;
  user: AdminUserDetail;
}

export interface UserDeletionNoticeProps {
  onCancel: (deletionId: number) => Promise<AdminMutationResult<true>>;
  /** Runs after an account was erased - leave the page, it no longer exists. */
  onErased: () => Promise<void> | void;
  /** Erases now, for a request whose erasure failed. */
  onRetry: (
    deletionId: number,
  ) => Promise<AdminMutationResult<{ status: "completed" | "failed" }>>;
  user: AdminUserDetail;
}

const useDeletionErrorToast = () => {
  const t = useTranslations("admin.user.show.delete");
  const tErrors = useTranslations("core.global.errors");

  return (status: number) => {
    toast.error(status === 409 ? t("failed") : tErrors("title"), {
      description:
        status === 409
          ? t("failed_desc")
          : status === 400
            ? t("self_desc")
            : tErrors("internal_server_error"),
    });
  };
};

export const UserDeletionNotice = ({
  onCancel,
  onErased,
  onRetry,
  user,
}: UserDeletionNoticeProps) => {
  const t = useTranslations("admin.user.show.delete");
  const showError = useDeletionErrorToast();
  const pending = user.pendingDeletion;
  if (!pending) return null;
  const failed = pending.status === "failed";

  return (
    <Alert
      icon={<TrashIcon aria-hidden weight="duotone" />}
      variant={failed ? "destructive" : "warning"}
    >
      <AlertTitle>
        {failed
          ? t("failed_title", { attempts: pending.attempts })
          : t("pending_title")}
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-1">
        {failed ? (
          <>
            {pending.lastError ? (
              <p className="text-destructive [&_code]:bg-destructive/10 break-words [&_code]:rounded [&_code]:px-1 [&_code]:font-mono [&_code]:text-xs">
                {pending.lastError}
              </p>
            ) : null}
            <p>{t("failed_hint")}</p>
          </>
        ) : (
          <p>
            {t(
              pending.source === "admin"
                ? "scheduled_by_admin"
                : "scheduled_by_member",
            )}{" "}
            <DateFormat date={pending.scheduledAt} showFullDate />
          </p>
        )}
      </AlertDescription>
      <div className="flex flex-wrap gap-2 pt-2">
        {failed ? (
          <ConfirmActionAlertDialog
            description={t("retry.desc")}
            icon={<ArrowClockwiseIcon aria-hidden />}
            onSubmit={async ({ onClose }) => {
              const result = await onRetry(pending.id);
              onClose();
              if (isAdminMutationError(result)) {
                if (isAdminConfirmationCancelled(result.error)) return;
                showError(result.error.status);

                return;
              }
              if (result.data.status === "failed") {
                toast.error(t("failed"), { description: t("failed_desc") });

                return;
              }
              toast.success(t("now.success"), {
                description: t("now.success_desc", { name: user.name }),
              });
              await onErased();
            }}
            textSubmit={
              <>
                <ArrowClockwiseIcon aria-hidden="true" />
                {t("retry.confirm")}
              </>
            }
            title={t("retry.title", { name: user.name })}
          >
            <Button size="sm" variant="destructive">
              <ArrowClockwiseIcon aria-hidden="true" />
              {t("retry.action")}
            </Button>
          </ConfirmActionAlertDialog>
        ) : null}
        <ConfirmActionAlertDialog
          description={t("cancel.desc")}
          icon={<ProhibitIcon aria-hidden weight="duotone" />}
          onSubmit={async ({ onClose }) => {
            const result = await onCancel(pending.id);
            onClose();
            if (isAdminMutationError(result)) {
              showError(result.error.status);

              return;
            }
            toast.success(t("cancel.success"), {
              description: t("cancel.success_desc", { name: user.name }),
            });
          }}
          submitVariant="default"
          textSubmit={
            <>
              <ProhibitIcon aria-hidden="true" weight="duotone" />
              {t("cancel.confirm")}
            </>
          }
          title={t("cancel.title", { name: user.name })}
        >
          <Button size="sm" variant="outline">
            <ProhibitIcon aria-hidden="true" weight="duotone" />
            {t("cancel.action")}
          </Button>
        </ConfirmActionAlertDialog>
      </div>
    </Alert>
  );
};

export const UserDeleteCard = ({
  onDelete,
  onErased,
  user,
}: UserDeleteCardProps) => {
  const t = useTranslations("admin.user.show.delete");
  const showError = useDeletionErrorToast();

  if (user.pendingDeletion?.status === "failed") return null;

  return (
    <DangerZone title={t("danger_zone")}>
      <DangerZoneItem description={<p>{t("desc")}</p>} title={t("title")}>
        <Dialog>
          <DialogTrigger render={<Button size="sm" variant="destructive" />}>
            <TrashIcon aria-hidden="true" weight="duotone" />
            {t("action")}
          </DialogTrigger>
          <DialogContent framed>
            <AuthCard
              footer={<DialogCancel />}
              form={
                <>
                  <AuthDialogHeader
                    description={t("dialog_desc")}
                    icon={TrashIcon}
                    title={t("dialog_title", { name: user.name })}
                  />
                  <React.Suspense
                    fallback={
                      <div aria-busy="true" className="flex flex-col gap-4">
                        <span className="sr-only" role="status">
                          {t("dialog_title", { name: user.name })}
                        </span>
                        <Skeleton className="h-16 w-full" />
                        <Skeleton className="h-16 w-full" />
                        <Skeleton className="h-9 w-full" />
                      </div>
                    }
                  >
                    <UserDeleteForm
                      onDelete={onDelete}
                      onErased={onErased}
                      onFailure={showError}
                      user={user}
                    />
                  </React.Suspense>
                </>
              }
            />
          </DialogContent>
        </Dialog>
      </DangerZoneItem>
    </DangerZone>
  );
};
