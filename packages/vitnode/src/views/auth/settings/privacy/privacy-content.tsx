import {
  DownloadIcon,
  ShieldCheckIcon,
  TrashIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useNow, useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { lineIcon } from "@/lib/line-icon";
import { staggeredEnter } from "@/lib/motion";

import type {
  AccountDeletionStatus,
  DownloadPersonalDataResult,
  RequestAccountDeletionResult,
} from "./privacy-query";

import { AuthFieldSkeleton } from "../../auth-card";
import { DeletionCountdown } from "../../deletion-countdown";
import { SettingsGroup, SettingsRow } from "../settings-group";
import { SettingsPageHeading } from "../settings-page-heading";
import { DeletionDialogContent } from "./deletion-dialog-content";
import { DeletionScheduledDialog } from "./deletion-scheduled-dialog";

const DownloadLineIcon = lineIcon(DownloadIcon);

const DeleteAccountForm = React.lazy(async () =>
  import("./delete-account-form").then(module => ({
    default: module.DeleteAccountForm,
  })),
);

export interface PrivacySettingsContentProps {
  /** The ignored and blocked members list. Rendered below `visibility`. */
  blocks?: React.ReactNode;
  onCancelDeletion: () => Promise<boolean>;
  onDeletionScheduled: () => Promise<void>;
  onDownload: () => Promise<DownloadPersonalDataResult>;
  onRequestDeletion: (values: {
    password?: string;
  }) => Promise<RequestAccountDeletionResult>;
  status: AccountDeletionStatus;
  userName: string;
  /** Who can see the member's activity: online status, reactions. Rendered above the data export. */
  visibility?: React.ReactNode;
}

export const PrivacySettingsHeading = () => {
  const t = useTranslations("core.auth.settings.privacy");

  return <SettingsPageHeading page="privacy" title={t("title")} />;
};

const DownloadDataGroup = ({
  onDownload,
}: Pick<PrivacySettingsContentProps, "onDownload">) => {
  const t = useTranslations("core.auth.settings.privacy.export");
  const tErrors = useTranslations("core.global.errors");
  const [isPending, setIsPending] = React.useState(false);

  return (
    <SettingsGroup section="export" title={t("title")}>
      <SettingsRow
        description={t("desc")}
        icon={DownloadLineIcon}
        label={t("file")}
        stacked
      >
        <Button
          isLoading={isPending}
          onClick={async () => {
            setIsPending(true);
            try {
              const result = await onDownload();
              if (result === "downloaded") {
                toast.success(t("success"), {
                  description: t("success_desc"),
                });
              } else if (result === "failed") {
                toast.error(tErrors("title"), {
                  description: t("error_desc"),
                });
              }
            } finally {
              setIsPending(false);
            }
          }}
          variant="outline"
        >
          <DownloadIcon aria-hidden="true" />
          {t("action")}
        </Button>
      </SettingsRow>
    </SettingsGroup>
  );
};

const PendingDeletion = ({
  onCancelDeletion,
  pending,
}: Pick<PrivacySettingsContentProps, "onCancelDeletion"> & {
  pending: NonNullable<AccountDeletionStatus["pending"]>;
}) => {
  const t = useTranslations("core.auth.settings.privacy.delete");
  const tErrors = useTranslations("core.global.errors");
  const format = useFormatter();
  const [isPending, setIsPending] = React.useState(false);

  return (
    <li className="flex flex-col gap-3 py-4">
      <Alert variant="warning">
        <AlertTitle>{t("pending_title")}</AlertTitle>
        <AlertDescription className="leading-relaxed text-pretty">
          {t("pending_desc", {
            date: format.dateTime(new Date(pending.scheduledAt), {
              dateStyle: "long",
              timeStyle: "short",
            }),
          })}
          {pending.source === "admin" ? ` ${t("pending_by_admin")}` : null}
        </AlertDescription>
      </Alert>
      <Button
        className="self-start"
        isLoading={isPending}
        onClick={async () => {
          setIsPending(true);
          try {
            if (await onCancelDeletion()) {
              toast.success(t("cancel_success"), {
                description: t("cancel_success_desc"),
              });
            } else {
              toast.error(tErrors("title"), {
                description: tErrors("internal_server_error"),
              });
            }
          } finally {
            setIsPending(false);
          }
        }}
      >
        <ShieldCheckIcon aria-hidden="true" weight="duotone" />
        {t("cancel")}
      </Button>
    </li>
  );
};

const DAY_MS = 86_400_000;

const GraceCountdown = ({ graceDays }: { graceDays: number }) => {
  const t = useTranslations("core.auth.settings.privacy.delete");
  const format = useFormatter();
  const now = useNow();
  const scheduledAt = new Date(now.getTime() + graceDays * DAY_MS);

  return (
    <DeletionCountdown
      caption={t.rich("deleted_on", {
        date: () => (
          <time dateTime={scheduledAt.toISOString()}>
            {format.dateTime(scheduledAt, { dateStyle: "long" })}
          </time>
        ),
      })}
      days={graceDays}
      enter={staggeredEnter(2)}
      label={t("grace_days", { count: graceDays })}
    />
  );
};

const DeleteAccountGroup = ({
  onCancelDeletion,
  onDeletionScheduled,
  onRequestDeletion,
  status,
  userName,
}: Omit<PrivacySettingsContentProps, "onDownload">) => {
  const t = useTranslations("core.auth.settings.privacy.delete");
  const tErrors = useTranslations("core.global.errors");
  const [open, setOpen] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [scheduledAt, setScheduledAt] = React.useState<Date | null>(null);

  if (status.pending) {
    return (
      <SettingsGroup
        section="delete"
        title={
          <>
            <WarningIcon
              aria-hidden="true"
              className="size-4 shrink-0"
              weight="duotone"
            />
            {t("danger_zone")}
          </>
        }
        tone="danger"
      >
        <PendingDeletion
          onCancelDeletion={onCancelDeletion}
          pending={status.pending}
        />
      </SettingsGroup>
    );
  }

  if (status.staff || !status.allowed) {
    return (
      <SettingsGroup
        section="delete"
        title={
          <>
            <WarningIcon
              aria-hidden="true"
              className="size-4 shrink-0"
              weight="duotone"
            />
            {t("danger_zone")}
          </>
        }
        tone="danger"
      >
        <SettingsRow
          description={t(status.staff ? "staff_desc" : "not_allowed_desc")}
          icon={ShieldCheckIcon}
          label={t(status.staff ? "staff_title" : "not_allowed_title")}
        />
      </SettingsGroup>
    );
  }

  return (
    <SettingsGroup
      section="delete"
      title={
        <>
          <WarningIcon
            aria-hidden="true"
            className="size-4 shrink-0"
            weight="duotone"
          />
          {t("danger_zone")}
        </>
      }
      tone="danger"
    >
      <SettingsRow
        description={
          <div className="flex flex-col gap-2">
            <p>{t("desc", { days: status.graceDays })}</p>
            <p>{t("what")}</p>
          </div>
        }
        icon={TrashIcon}
        label={t("title")}
        stacked
      >
        <MotionFeatures>
          <AlertDialog
            onOpenChange={value => {
              if (!isSubmitting) setOpen(value);
            }}
            open={open}
          >
            <AlertDialogTrigger render={<Button variant="destructive" />}>
              <TrashIcon aria-hidden="true" weight="duotone" />
              {t("action")}
            </AlertDialogTrigger>
            <DeletionDialogContent
              description={t("dialog_desc")}
              footer={
                <AlertDialogCancel
                  disabled={isSubmitting}
                  size="sm"
                  variant="link"
                />
              }
              icon={
                <TrashIcon
                  aria-hidden
                  className="text-destructive size-10"
                  weight="duotone"
                />
              }
              title={t("dialog_title")}
            >
              {status.graceDays > 0 ? (
                <GraceCountdown graceDays={status.graceDays} />
              ) : null}
              <React.Suspense
                fallback={
                  <div aria-busy="true" className="flex flex-col gap-5">
                    <div className="flex flex-col gap-4">
                      {status.hasPassword ? (
                        <AuthFieldSkeleton labelClassName="w-32" />
                      ) : null}
                      <AuthFieldSkeleton labelClassName="w-40" />
                    </div>
                    <Skeleton className="h-9 w-full" />
                  </div>
                }
              >
                <DeleteAccountForm
                  hasPassword={status.hasPassword}
                  onSubmit={async values => {
                    setIsSubmitting(true);
                    const result = await onRequestDeletion(values).finally(
                      () => {
                        setIsSubmitting(false);
                      },
                    );
                    if (result.ok) {
                      setOpen(false);
                      setScheduledAt(result.scheduledAt);

                      return result;
                    }

                    if (result.error === "reauthentication_required") {
                      setOpen(false);
                      toast.error(t("reauth_title"), {
                        description: t("reauth_desc"),
                      });
                    } else if (result.error === "staff_account") {
                      setOpen(false);
                      toast.error(t("staff_title"), {
                        description: t("staff_desc"),
                      });
                    } else if (result.error === "not_allowed") {
                      setOpen(false);
                      toast.error(t("not_allowed_title"), {
                        description: t("not_allowed_desc"),
                      });
                    } else if (
                      result.error !== "cancelled" &&
                      result.error !== "invalid_password"
                    ) {
                      toast.error(tErrors("title"), {
                        description: tErrors("internal_server_error"),
                      });
                    }

                    return result;
                  }}
                  userName={userName}
                />
              </React.Suspense>
            </DeletionDialogContent>
          </AlertDialog>
        </MotionFeatures>
        <DeletionScheduledDialog
          onDone={onDeletionScheduled}
          scheduledAt={scheduledAt}
        />
      </SettingsRow>
    </SettingsGroup>
  );
};

export const PrivacySettingsContent = ({
  blocks,
  onCancelDeletion,
  onDeletionScheduled,
  onDownload,
  onRequestDeletion,
  status,
  userName,
  visibility,
}: PrivacySettingsContentProps) => (
  <>
    <PrivacySettingsHeading />
    {visibility}
    {blocks}
    <DownloadDataGroup onDownload={onDownload} />
    <DeleteAccountGroup
      onCancelDeletion={onCancelDeletion}
      onDeletionScheduled={onDeletionScheduled}
      onRequestDeletion={onRequestDeletion}
      status={status}
      userName={userName}
    />
  </>
);
