import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryOptions } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ArrowClockwiseIcon } from "@/icons/arrow-clockwise";
import { UserPlusIcon } from "@/icons/user-plus";
import { UsersIcon } from "@/icons/users";
import { fetcher } from "@/tanstack/fetcher";
import { PROFILE_QUERY_ROOT } from "@/views/profile/profile-query";

import { SETTINGS_ROW, SettingsGroup, SettingsRow } from "../settings-group";

/** A member's follow privacy, as `GET /users/me/follow-settings` returns it. */
export interface MemberFollowSettings {
  allowFollowers: boolean;
  showFollows: boolean;
}

class FollowSettingsRequestError extends Error {
  constructor(status: number) {
    super(`Follow settings request failed with ${status}.`);
    this.name = "FollowSettingsRequestError";
  }
}

const memberFollowSettingsQueryKey = (userId: number) =>
  ["vitnode", "member-follow-settings", userId] as const;

/** The member's follow privacy, for the section and its page loader. */
export const memberFollowSettingsQueryOptions = (userId: number) =>
  queryOptions({
    queryFn: async (): Promise<MemberFollowSettings> => {
      const response = await fetcher({
        plugin: "@vitnode/core",
        method: "get",
        module: "users",
        path: "/me/follow-settings",
      });
      if (!response.ok) throw new FollowSettingsRequestError(response.status);

      return await response.json();
    },
    queryKey: memberFollowSettingsQueryKey(userId),
  });

const saveMemberFollowSettings = async (
  body: MemberFollowSettings,
): Promise<MemberFollowSettings> => {
  const response = await fetcher({
    plugin: "@vitnode/core",
    method: "put",
    module: "users",
    path: "/me/follow-settings",
    args: { body },
  });
  if (!response.ok) throw new FollowSettingsRequestError(response.status);

  return await response.json();
};

const ROWS = [
  {
    description: "allow_desc",
    key: "allowFollowers",
    label: "allow",
  },
  {
    description: "show_desc",
    key: "showFollows",
    label: "show",
  },
] as const;

/**
 * **Settings → Privacy → Followers**: whether others may follow the member
 * and whether their follower and following lists are public. Each switch
 * saves at once.
 */
export const FollowPrivacySettings = ({ userId }: { userId: number }) => {
  const t = useTranslations("core.auth.settings.member_follows");
  const tErrors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const query = useQuery(memberFollowSettingsQueryOptions(userId));
  const id = React.useId();

  const mutation = useMutation({
    mutationFn: saveMemberFollowSettings,
    onError: () => {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });
    },
    onSuccess: async saved => {
      queryClient.setQueryData(memberFollowSettingsQueryKey(userId), saved);
      toast.success(t("saved"), { description: t("saved_desc") });
      // The profile shows the Follow button and the lists by these settings.
      await queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_ROOT });
    },
  });

  if (query.isPending) {
    return (
      <SettingsGroup section="followers" title={t("title")}>
        {ROWS.map(row => (
          <li aria-hidden="true" className={SETTINGS_ROW} key={row.key}>
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-4 w-full max-w-80" />
            </div>
            <Skeleton className="h-5 w-9 rounded-full" />
          </li>
        ))}
      </SettingsGroup>
    );
  }

  if (query.isError) {
    return (
      <SettingsGroup section="followers" title={t("title")}>
        <li>
          <Empty role="alert">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <UsersIcon aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t("load_error.title")}</EmptyTitle>
              <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                isLoading={query.isFetching}
                onClick={() => void query.refetch()}
                variant="outline"
              >
                <ArrowClockwiseIcon aria-hidden="true" />
                {tErrors("try_again")}
              </Button>
            </EmptyContent>
          </Empty>
        </li>
      </SettingsGroup>
    );
  }

  const value = mutation.isPending ? mutation.variables : query.data;

  return (
    <SettingsGroup section="followers" title={t("title")}>
      {ROWS.map(({ description, key, label }) => (
        <SettingsRow
          description={t(description)}
          descriptionId={`${id}-${key}-desc`}
          icon={key === "allowFollowers" ? UserPlusIcon : UsersIcon}
          key={key}
          label={t(label)}
          labelId={`${id}-${key}`}
        >
          <Switch
            aria-describedby={`${id}-${key}-desc`}
            aria-labelledby={`${id}-${key}`}
            checked={value[key]}
            disabled={mutation.isPending}
            onCheckedChange={checked => {
              mutation.mutate({ ...value, [key]: checked });
            }}
          />
        </SettingsRow>
      ))}
    </SettingsGroup>
  );
};
