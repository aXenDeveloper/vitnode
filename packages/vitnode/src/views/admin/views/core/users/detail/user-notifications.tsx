import { BellIcon, BellSlashIcon } from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";
import type { NotificationPreferenceTypeView } from "@/views/notifications/notifications-query";

import { EmptyMessage } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadErrorEmpty } from "@/views/error/load-error";
import {
  type NotificationTypesPatch,
  NotificationTypesTable,
} from "@/views/notifications/settings/types-table";

import type { AdminUserDetail } from "./user-query";

import { useFailureToast } from "./use-failure-toast";
import { updateAdminUserNotificationPreferences } from "./user-account-mutations";
import {
  adminUserNotificationsQueryKey,
  adminUserNotificationsQueryOptions,
  adminUserPushQueryOptions,
} from "./user-account-query";

export const UserNotificationsPanel = ({
  adminUserId,
  canEdit,
  user,
}: {
  adminUserId: AdminIdentity;
  canEdit: boolean;
  user: AdminUserDetail;
}) => {
  const t = useTranslations("admin.user.show.notifications");
  const tError = useTranslations("core.global.errors");
  const showFailure = useFailureToast();
  const queryClient = useQueryClient();
  const key = { adminUserId, userId: user.id };
  const queryKey = adminUserNotificationsQueryKey(key);
  const { data, isError, isFetching, isPending, refetch } = useQuery(
    adminUserNotificationsQueryOptions(key),
  );
  const { data: push } = useQuery(adminUserPushQueryOptions(key));

  const save = async (patch: NotificationTypesPatch) => {
    queryClient.setQueryData<NotificationPreferenceTypeView[]>(
      queryKey,
      current =>
        current?.map(type => ({
          ...type,
          value: { ...type.value, ...patch[type.id] },
        })),
    );

    const result = await updateAdminUserNotificationPreferences(user.id, patch);

    if ("error" in result) {
      showFailure();
    } else {
      toast.success(t("saved"), {
        description: t("savedDesc", { name: user.name }),
      });
    }
    // Two quick changes can be answered out of order, so neither answer is
    // kept: the last save to finish reads what is stored.
    await queryClient.invalidateQueries({ queryKey });
  };

  if (isPending) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-40 w-full rounded-md" />
      </div>
    );
  }

  if (isError) {
    return (
      <LoadErrorEmpty
        className="md:p-6"
        description={t("loadError.desc")}
        icon={<BellSlashIcon aria-hidden="true" weight="duotone" />}
        retry={{
          isLoading: isFetching,
          label: tError("try_again"),
          onClick: () => void refetch(),
          size: "sm",
        }}
        title={t("loadError.title")}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
        {t("desc", { name: user.name })}
        {push?.enabled ? (
          <> {t("push_devices", { count: push.devices })}</>
        ) : null}
      </p>
      {data.length === 0 ? (
        <EmptyMessage
          illustration="notifications"
          icon={<BellIcon aria-hidden weight="duotone" />}
        >
          {t("empty")}
        </EmptyMessage>
      ) : (
        <NotificationTypesTable
          className="bg-card ring-foreground/10 overflow-clip rounded-md shadow-xs ring-1"
          headClassName="sticky top-0 z-1"
          disabled={!canEdit}
          onChange={patch => {
            void save(patch);
          }}
          types={data}
        />
      )}
    </div>
  );
};
