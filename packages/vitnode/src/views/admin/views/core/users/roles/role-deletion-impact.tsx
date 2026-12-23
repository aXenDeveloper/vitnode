import {
  keepPreviousData,
  queryOptions,
  useQuery,
} from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { RevealPanel } from "@/components/reveal-panel";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useLastPresent } from "@/hooks/use-last-present";
import { useAdminIdentity } from "@/tanstack/admin/identity";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import {
  ADMIN_ROLES_SCREEN,
  adminScopedQueryKey,
} from "@/views/admin/views/core/shared/admin-scope";

const fetchRoleDeletionImpact = async (
  roleId: number,
  moveToRoleId: number | undefined,
) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { params: { id: roleId }, query: { moveToRoleId } },
    method: "get",
    module: "admin/roles",
    path: "/{id}/deletion-impact",
  });
  if (!response.ok) {
    throw new AdminRequestError(
      response.status,
      "what deleting a role does",
      `id=${roleId}`,
    );
  }

  return await response.json();
};

export type RoleDeletionImpact = Awaited<
  ReturnType<typeof fetchRoleDeletionImpact>
>;

const roleDeletionImpactQueryOptions = ({
  adminUserId,
  moveToRoleId,
  roleId,
}: {
  adminUserId: AdminIdentity;
  moveToRoleId: number | undefined;
  roleId: number;
}) =>
  queryOptions({
    queryFn: async () => await fetchRoleDeletionImpact(roleId, moveToRoleId),
    queryKey: [
      ...adminScopedQueryKey(ADMIN_ROLES_SCREEN, adminUserId),
      "deletion-impact",
      roleId,
      moveToRoleId ?? null,
    ],
    // Restrictions change under an open dialog, and the delete checks again.
    refetchOnMount: true,
    retry: false,
    staleTime: 0,
  });

/**
 * What deleting the role does to who is restricted, once `enabled`. `isChecking`
 * until the answer is for this very target. A failed read leaves the decision to
 * the delete itself.
 */
export const useRoleDeletionImpact = ({
  enabled,
  moveToRoleId,
  roleId,
}: {
  enabled: boolean;
  moveToRoleId: number | undefined;
  roleId: number;
}) => {
  const adminUserId = useAdminIdentity();
  const query = useQuery({
    ...roleDeletionImpactQueryOptions({ adminUserId, moveToRoleId, roleId }),
    enabled,
    placeholderData: keepPreviousData,
  });

  return {
    impact: enabled && !query.isError ? query.data : undefined,
    isChecking: enabled && (query.isPending || query.isPlaceholderData),
  };
};

/** Says who gets which restrictions, or why this admin can’t do it. */
export const RoleDeletionImpactAlert = ({
  impact,
  isChecking,
}: {
  impact: RoleDeletionImpact | undefined;
  isChecking: boolean;
}) => {
  const t = useTranslations("admin.role.delete.impact");
  const tTypes = useTranslations("admin.role.sanctions.types");
  const format = useFormatter();
  const id = React.useId();
  const matters =
    impact &&
    (!impact.allowed || impact.gainedCount > 0 || impact.ended.length > 0)
      ? impact
      : null;
  const shown = useLastPresent(matters);
  const listOf = (types: RoleDeletionImpact["ended"]) =>
    format.list(types.map(type => tTypes(type)));

  return (
    <RevealPanel className="overflow-y-clip" id={id} open={matters !== null}>
      {shown ? (
        <Alert
          aria-busy={isChecking}
          variant={shown.allowed ? "warning" : "destructive"}
        >
          <AlertTitle>
            {shown.allowed ? t("title") : t("refused.title")}
          </AlertTitle>
          <AlertDescription className="flex flex-col gap-1">
            {shown.gainedCount > 0 ? (
              <span>
                {t("gained", {
                  count: shown.gainedCount,
                  types: listOf(shown.gained),
                })}
              </span>
            ) : null}
            {shown.ended.length > 0 ? (
              <span>{t("ended", { types: listOf(shown.ended) })}</span>
            ) : null}
            {shown.allowed ? null : <span>{t("refused.desc")}</span>}
          </AlertDescription>
        </Alert>
      ) : null}
    </RevealPanel>
  );
};
