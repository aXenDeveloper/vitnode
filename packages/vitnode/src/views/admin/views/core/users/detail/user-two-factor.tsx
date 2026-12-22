import type { StaffPermissionSet } from "@vitnode/api/lib/permission-staff";

import { DeviceMobileIcon, ShieldSlashIcon } from "@phosphor-icons/react/ssr";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { hasStaffPermission } from "@vitnode/api/lib/staff-permission";
import { manifest } from "@vitnode/api/manifest";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import {
  type AdminMutationResult,
  isAdminConfirmationCancelled,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";
import { ADMIN_USER_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import type { AdminUserDetail } from "./user-query";

import { useFailureToast } from "./use-failure-toast";
import { adminUserQueryKey } from "./user-query";

/** `admin.users.can_reset_mfa`, plus `can_edit_admin` for a staff account. */
export const canResetAdminUserMfa = (
  permissions: StaffPermissionSet,
  { isStaff }: { isStaff: boolean },
): boolean =>
  hasStaffPermission(permissions, ADMIN_USER_PERMISSIONS.resetMfa) &&
  (!isStaff ||
    hasStaffPermission(permissions, ADMIN_USER_PERMISSIONS.editAdmin));

interface AdminUserMfaKey {
  adminUserId: AdminIdentity;
  userId: number;
}

const adminUserMfaQueryKey = ({ adminUserId, userId }: AdminUserMfaKey) =>
  [...adminUserQueryKey({ adminUserId, id: String(userId) }), "mfa"] as const;

const fetchAdminUserMfa = async (userId: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { params: { id: String(userId) } },
    method: "get",
    module: "admin/users",
    path: "/{id}/mfa",
  });
  if (!response.ok) {
    throw new AdminRequestError(
      response.status,
      "a user's two-factor sign-in",
      `id=${userId}`,
    );
  }

  return await response.json();
};

const adminUserMfaQueryOptions = (key: AdminUserMfaKey) =>
  queryOptions({
    queryFn: async () => await fetchAdminUserMfa(key.userId),
    queryKey: adminUserMfaQueryKey(key),
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

const resetAdminUserMfa = async (
  userId: number,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id: String(userId) } },
        method: "delete",
        module: "admin/users",
        options: { credentials: "include" },
        path: "/{id}/mfa",
      }),
  });

/**
 * AdminCP → user → Security: whether the user has two-factor sign-in on, and
 * **Reset 2FA** for a locked-out member (audited, the member is notified).
 */
export const UserTwoFactorSection = ({
  adminUserId,
  canReset,
  user,
}: {
  adminUserId: AdminIdentity;
  canReset: boolean;
  user: AdminUserDetail;
}) => {
  const t = useTranslations("admin.user.show.security.two_factor");
  const format = useFormatter();
  const queryClient = useQueryClient();
  const showFailure = useFailureToast();
  const key = { adminUserId, userId: user.id };
  const query = useQuery(adminUserMfaQueryOptions(key));
  const enabledAt = query.data?.enabledAt
    ? new Date(query.data.enabledAt)
    : null;

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
        {t("title")}
      </h3>
      <div className="flex items-center gap-3">
        <span className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-lg">
          <DeviceMobileIcon
            aria-hidden="true"
            className="size-4"
            weight="duotone"
          />
        </span>
        <span className="text-foreground flex-1 text-sm">
          {query.isPending ? (
            <Skeleton className="h-4 w-40" />
          ) : query.isError ? (
            <span className="text-muted-foreground" role="alert">
              {t("load_error")}
            </span>
          ) : enabledAt ? (
            t("on_since", {
              count: query.data.recoveryCodesLeft,
              date: format.dateTime(enabledAt, { dateStyle: "medium" }),
            })
          ) : (
            <span className="text-muted-foreground">{t("off")}</span>
          )}
        </span>
        {canReset && enabledAt ? (
          <ConfirmActionAlertDialog
            description={t("reset_desc", { name: user.name })}
            icon={<ShieldSlashIcon aria-hidden weight="duotone" />}
            onSubmit={async ({ onClose }) => {
              const result = await resetAdminUserMfa(user.id);
              if ("error" in result) {
                if (!isAdminConfirmationCancelled(result.error)) {
                  showFailure();
                }

                return;
              }
              await queryClient.invalidateQueries({
                queryKey: adminUserMfaQueryKey(key),
              });
              toast.success(t("reset_done"), {
                description: t("reset_done_desc", { name: user.name }),
              });
              onClose();
            }}
            textSubmit={t("reset_submit")}
            title={t("reset_title", { name: user.name })}
          >
            <Button size="xs" variant="outline">
              <ShieldSlashIcon aria-hidden="true" weight="duotone" />
              {t("reset")}
            </Button>
          </ConfirmActionAlertDialog>
        ) : null}
      </div>
    </section>
  );
};
