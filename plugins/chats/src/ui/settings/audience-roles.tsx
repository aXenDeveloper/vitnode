import { useQuery } from "@tanstack/react-query";
import { RoleFormat } from "@vitnode/core/components/role-format";
import { Button } from "@vitnode/core/components/ui/button";
import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { SettingsRow } from "@vitnode/core/views/auth/settings/settings-group";
import React from "react";
import { useTranslations } from "use-intl";

import { useViewerId } from "@/client/viewer";

import { audienceRolesQueryOptions } from "./roles-query";

/** Which roles may write, shown while the audience is "Members with certain roles". */
export const AudienceRoles = ({
  onChange,
  roleIds,
}: {
  onChange: (roleIds: number[]) => void;
  roleIds: readonly number[];
}) => {
  const t = useTranslations("@vitnode/chats.settings.privacy.roles");
  const viewerId = useViewerId() ?? 0;
  const id = React.useId();
  const query = useQuery(audienceRolesQueryOptions(viewerId));

  return (
    <SettingsRow
      description={query.data && roleIds.length === 0 ? t("none") : t("desc")}
      label={t("label")}
      labelId={id}
      stacked
    >
      {query.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-5 w-36" />
        </div>
      ) : query.isError ? (
        <div className="flex flex-col items-start gap-2" role="alert">
          <p className="text-sm leading-relaxed">{t("load_error")}</p>
          <Button
            isLoading={query.isFetching}
            onClick={() => void query.refetch()}
            size="sm"
            variant="outline"
          >
            {t("retry")}
          </Button>
        </div>
      ) : (
        <div
          aria-labelledby={id}
          className="flex w-full flex-col gap-2"
          role="group"
        >
          {query.data.map(role => (
            <label
              className="flex cursor-pointer items-center gap-2 text-sm pointer-coarse:min-h-11"
              htmlFor={`${id}-${role.id}`}
              key={role.id}
            >
              <Checkbox
                checked={roleIds.includes(role.id)}
                id={`${id}-${role.id}`}
                onCheckedChange={checked => {
                  onChange(
                    checked
                      ? [...roleIds, role.id]
                      : roleIds.filter(other => other !== role.id),
                  );
                }}
              />
              <RoleFormat role={role} />
            </label>
          ))}
        </div>
      )}
    </SettingsRow>
  );
};
