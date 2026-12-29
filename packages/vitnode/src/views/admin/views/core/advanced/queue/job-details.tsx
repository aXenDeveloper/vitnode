import { ArrowClockwiseIcon, StopCircleIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ContentConfirmAction } from "@/components/confirm-action/content";
import { AdminStaffPermissionGate } from "@/components/staff-permission/provider";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { PriorityIcon } from "@/components/ui/priority-icon";
import { RetryTimeline } from "@/components/ui/retry-timeline";
import { debugQueueQueryKey } from "@/views/admin/views/core/debug/debug-query";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { ADMIN_DEBUG_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import type { QueueTaskRow } from "./queue-query";

import { manageQueueTask, queueQueryRoot } from "./queue-query";

const JobAction = ({ row }: { row: QueueTaskRow }) => {
  const t = useTranslations("admin.advanced.queue");
  const errors = useTranslations("core.global.errors");
  const client = useQueryClient();
  const { revision, status } = row;
  if (!revision || (status !== "failed" && status !== "pending")) return null;

  if (
    status === "pending" &&
    row.pluginId === "@vitnode/core" &&
    row.name === "storage-recovery"
  )
    return null;

  const action = status === "failed" ? "retry" : "cancel";
  const Icon = action === "retry" ? ArrowClockwiseIcon : StopCircleIcon;

  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <Button variant="outline">
            <Icon aria-hidden weight="duotone" />
            {t(`${action}.label`)}
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t(`${action}.title`, { id: String(row.id), name: row.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t(`${action}.description`)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ContentConfirmAction
          onSubmit={async ({ onClose }) => {
            const result = await manageQueueTask({
              action,
              id: row.id,
              revision,
            });
            if (isAdminMutationError(result)) {
              if (result.error.status !== 409) {
                toast.error(t("error"), {
                  description:
                    result.error.status === 403
                      ? errors("403.desc")
                      : errors("internal_server_error"),
                });

                return;
              }
              toast.error(t("error"), { description: t("conflict") });
            } else {
              toast.success(t(`${action}.success`), {
                description: t(`${action}.result`, { id: String(row.id) }),
              });
            }
            onClose();
            await Promise.all([
              client.invalidateQueries({ queryKey: queueQueryRoot }),
              client.invalidateQueries({ queryKey: debugQueueQueryKey }),
            ]);
          }}
          submitVariant={action === "retry" ? "default" : "destructive"}
          textSubmit={
            <>
              <Icon aria-hidden weight="duotone" />
              {t(`${action}.label`)}
            </>
          }
        />
      </AlertDialogContent>
    </AlertDialog>
  );
};

export const JobDetails = ({ row }: { row: QueueTaskRow }) => {
  const t = useTranslations("admin.advanced.queue.list");

  return (
    <div className="flex min-w-0 flex-col items-start gap-3 p-3 text-sm whitespace-normal">
      <dl className="flex gap-2">
        <dt className="text-muted-foreground">{t("priority")}</dt>
        <dd className="flex items-center gap-1.5 tabular-nums">
          <PriorityIcon priority={row.priority} />
          {row.priority}
        </dd>
      </dl>
      <RetryTimeline
        job={row}
        labels={{
          attempts: t("attempts"),
          availableAt: t("availableAt"),
          createdAt: t("createdAt"),
          finished: t("finished"),
          lastError: t("lastError"),
          started: t("started"),
        }}
      />
      <AdminStaffPermissionGate {...ADMIN_DEBUG_PERMISSIONS.manageQueue}>
        <JobAction key={row.revision} row={row} />
      </AdminStaffPermissionGate>
    </div>
  );
};
