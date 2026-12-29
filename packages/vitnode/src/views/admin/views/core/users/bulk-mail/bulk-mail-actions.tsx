import {
  CalendarDotsIcon,
  CalendarXIcon,
  EnvelopeIcon,
  PaperPlaneTiltIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type {
  AdminMutationResult,
} from "@/views/admin/views/core/shared/admin-mutation";

import {
  ConfirmActionAlertDialog,
} from "@/components/confirm-action/confirm-action-alert-dialog";
import { AutoForm } from "@/components/form/auto-form";
import { AutoFormDateTime } from "@/components/form/fields/date-time";
import {
  useAdminStaffPermission,
} from "@/components/staff-permission/provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useAdminIdentity } from "@/tanstack/admin/identity";
import {
  isAdminMutationError,
} from "@/views/admin/views/core/shared/admin-mutation";
import {
  ADMIN_BULK_MAIL_PERMISSIONS,
} from "@/views/admin/views/core/shared/admin-permissions";

import type { AdminBulkMail } from "./bulk-mail-query";

import {
  bulkMailErrorCode,
  cancelAdminBulkMail,
  deleteAdminBulkMail,
  sendAdminBulkMail,
  testAdminBulkMail,
} from "./bulk-mail-mutations";
import { adminBulkMailQueryRoot } from "./bulk-mail-query";

const ERROR_CODES = [
  "content_required",
  "delivery_failed",
  "email_not_configured",
  "invalid_status",
  "no_recipients",
  "not_editable",
  "not_found",
  "notice_reason_required",
  "schedule_in_past",
] as const;

const isKnownErrorCode = (
  code: null | string,
): code is (typeof ERROR_CODES)[number] =>
  (ERROR_CODES as readonly (null | string)[]).includes(code);

/** Shows the API's reason for a refused action, or a generic error. */
export const useBulkMailErrorToast = () => {
  const t = useTranslations("admin.bulk_mail.errors");
  const tErrors = useTranslations("core.global.errors");

  return React.useCallback(
    (error: { message?: string; status: number }) => {
      const code = bulkMailErrorCode(error.message);
      toast.error(tErrors("title"), {
        description: isKnownErrorCode(code)
          ? t(code)
          : error.status === 403
            ? tErrors("403.desc")
            : tErrors("internal_server_error"),
      });
    },
    [t, tErrors],
  );
};

export const useRefreshBulkMails = () => {
  const queryClient = useQueryClient();
  const adminUserId = useAdminIdentity();

  return React.useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: adminBulkMailQueryRoot(adminUserId),
    });
  }, [adminUserId, queryClient]);
};

const useRunAction = () => {
  const showError = useBulkMailErrorToast();
  const refresh = useRefreshBulkMails();

  return async <T,>(
    run: () => Promise<AdminMutationResult<T>>,
    onDone: (data: T) => void,
  ): Promise<boolean> => {
    const result = await run();
    if (isAdminMutationError(result)) {
      showError(result.error);

      return false;
    }
    await refresh();
    onDone(result.data);

    return true;
  };
};

const isFuture = (value: null | string): boolean =>
  value !== null && Date.parse(value) > Date.now();

const ScheduleDialog = ({
  disabled,
  mail,
}: {
  disabled: boolean;
  mail: AdminBulkMail;
}) => {
  const t = useTranslations("admin.bulk_mail.actions.schedule");
  const format = useFormatter();
  const runAction = useRunAction();
  const [open, setOpen] = React.useState(false);
  const formSchema = z.object({
    scheduledAt: z
      .string()
      .nullable()
      .default(mail.scheduledAt ?? null)
      .refine(isFuture, { message: t("past") }),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    if (!values.scheduledAt) return;
    const at = values.scheduledAt;
    await runAction(
      async () => await sendAdminBulkMail(mail.id, at),
      () => {
        toast.success(t("success"), {
          description: t("success_desc", {
            date: format.dateTime(new Date(at), {
              dateStyle: "medium",
              timeStyle: "short",
            }),
          }),
        });
        setOpen(false);
      },
    );
  };

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <DialogTrigger
        render={
          <Button disabled={disabled} variant="outline">
            <CalendarDotsIcon aria-hidden="true" />
            {mail.status === "scheduled" ? t("reschedule") : t("button")}
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("desc")}</DialogDescription>
        </DialogHeader>
        <AutoForm
          fields={[
            {
              id: "scheduledAt",
              component: props => (
                <AutoFormDateTime {...props} label={t("label")} />
              ),
            },
          ]}
          formSchema={formSchema}
          onSubmit={onSubmit}
          submitButtonProps={{
            children: (
              <>
                <CalendarDotsIcon aria-hidden="true" />
                {t("submit")}
              </>
            ),
          }}
        />
      </DialogContent>
    </Dialog>
  );
};

/**
 * Test, schedule, send now and delete for a saved draft or scheduled mail.
 * `isDirty` disables them until the editor's changes are saved, so what is
 * tested or sent is what the admin sees.
 */
export const BulkMailActions = ({
  audienceCount,
  isDirty,
  mail,
  onDeleted,
}: {
  audienceCount: null | number;
  isDirty: boolean;
  mail: AdminBulkMail;
  onDeleted: () => Promise<void> | void;
}) => {
  const t = useTranslations("admin.bulk_mail.actions");
  const runAction = useRunAction();
  const showError = useBulkMailErrorToast();
  const refresh = useRefreshBulkMails();
  const canCreate = useAdminStaffPermission(ADMIN_BULK_MAIL_PERMISSIONS.create);
  const canSendNewsletter = useAdminStaffPermission(
    ADMIN_BULK_MAIL_PERMISSIONS.send,
  );
  const canSendNotice = useAdminStaffPermission(
    ADMIN_BULK_MAIL_PERMISSIONS.sendNotice,
  );
  const canSend = mail.kind === "notice" ? canSendNotice : canSendNewsletter;
  const [isTesting, setIsTesting] = React.useState(false);

  return (
    <div className="flex flex-col gap-3">
      {isDirty ? (
        <p className="text-muted-foreground text-sm" role="status">
          {t("save_first")}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {canCreate ? (
          <Button
            disabled={isDirty}
            isLoading={isTesting}
            onClick={async () => {
              setIsTesting(true);
              await runAction(
                async () => await testAdminBulkMail(mail.id),
                data => {
                  toast.success(t("test.success"), {
                    description: t("test.success_desc", { email: data.email }),
                  });
                },
              );
              setIsTesting(false);
            }}
            variant="outline"
          >
            <EnvelopeIcon aria-hidden="true" />
            {t("test.button")}
          </Button>
        ) : null}

        {canSend ? (
          <>
            <ScheduleDialog disabled={isDirty || isTesting} mail={mail} />
            <ConfirmActionAlertDialog
              description={t("send.desc", { count: audienceCount ?? 0 })}
              icon={<PaperPlaneTiltIcon aria-hidden="true" />}
              onSubmit={async ({ onClose }) => {
                await runAction(
                  async () => await sendAdminBulkMail(mail.id),
                  data => {
                    toast.success(t("send.success"), {
                      description: t("send.success_desc", {
                        count: data.totalRecipients ?? 0,
                      }),
                    });
                    onClose();
                  },
                );
              }}
              submitVariant="default"
              textSubmit={t("send.submit")}
              title={t("send.title")}
            >
              <Button disabled={isDirty || isTesting}>
                <PaperPlaneTiltIcon aria-hidden="true" />
                {t("send.button")}
              </Button>
            </ConfirmActionAlertDialog>
          </>
        ) : null}

        {mail.status === "scheduled" && canSendNewsletter ? (
          <ConfirmActionAlertDialog
            description={t("unschedule.desc")}
            onSubmit={async ({ onClose }) => {
              await runAction(
                async () => await cancelAdminBulkMail(mail.id),
                () => {
                  toast.success(t("unschedule.success"), {
                    description: t("unschedule.success_desc"),
                  });
                  onClose();
                },
              );
            }}
            textSubmit={t("unschedule.submit")}
            title={t("unschedule.title")}
          >
            <Button variant="outline">
              <CalendarXIcon aria-hidden="true" />
              {t("unschedule.button")}
            </Button>
          </ConfirmActionAlertDialog>
        ) : null}

        {mail.status === "draft" && canCreate ? (
          <ConfirmActionAlertDialog
            description={t("delete.desc")}
            onSubmit={async ({ onClose }) => {
              const result = await deleteAdminBulkMail(mail.id);
              if (isAdminMutationError(result)) {
                showError(result.error);

                return;
              }
              toast.success(t("delete.success"), {
                description: t("delete.success_desc"),
              });
              onClose();
              // Leave the page first: refreshing while it is open would
              // re-read a mail that no longer exists.
              await onDeleted();
              await refresh();
            }}
            textSubmit={t("delete.submit")}
          >
            <Button className="sm:ms-auto" variant="ghost">
              <TrashIcon aria-hidden="true" />
              {t("delete.button")}
            </Button>
          </ConfirmActionAlertDialog>
        ) : null}
      </div>
    </div>
  );
};
