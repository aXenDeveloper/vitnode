import type { NotificationEmailMode } from "@vitnode/api/lib/notifications/types";

import { BellIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { NotificationPreferencesView } from "@/views/notifications/notifications-query";

import { EmptyMessage } from "@/components/ui/empty";
import { SettingsGroup } from "@/views/auth/settings/settings-group";
import { SettingsPageHeading } from "@/views/auth/settings/settings-page-heading";
import { updateNotificationPreferencesInBrowser } from "@/views/notifications/notifications-actions";
import {
  notificationPreferencesQueryKey,
  notificationPreferencesQueryOptions,
} from "@/views/notifications/notifications-query";
import { NotificationChannelsGroup } from "@/views/notifications/settings/channels-card";
import {
  emailChannelState,
  emailOffPatch,
  emailOnPatch,
  emailSnapshot,
} from "@/views/notifications/settings/email-channel";
import { FollowPreferencesCard } from "@/views/notifications/settings/follow-card";
import { MemberFollowsCard } from "@/views/notifications/settings/member-follows-card";
import {
  PushRows,
  PushUnavailableRow,
} from "@/views/notifications/settings/push-rows";
import { NotificationTypesTable } from "@/views/notifications/settings/types-table";

import { sessionQueryOptions } from "../auth/session-query";

type UpdateBody = Parameters<typeof updateNotificationPreferencesInBrowser>[0];

const usePreferenceSaver = (userId: number) => {
  const queryClient = useQueryClient();
  const t = useTranslations("core.auth.settings.notifications");
  const tErrors = useTranslations("core.global.errors");

  return React.useCallback(
    async (body: UpdateBody, description?: string): Promise<boolean> => {
      const key = notificationPreferencesQueryKey(userId);
      queryClient.setQueryData<NotificationPreferencesView>(key, data =>
        data
          ? {
              ...data,
              followEmailEnabled:
                body.followEmailEnabled ?? data.followEmailEnabled,
              push: {
                ...data.push,
                previews: body.pushPreviews ?? data.push.previews,
              },
              types: data.types.map(type =>
                body.types?.[type.id]
                  ? {
                      ...type,
                      value: { ...type.value, ...body.types[type.id] },
                    }
                  : type,
              ),
            }
          : data,
      );

      let saved = true;
      try {
        await updateNotificationPreferencesInBrowser(body);
        toast.success(t("saved"), {
          description: description ?? t("saved_desc"),
        });
      } catch {
        saved = false;
        toast.error(tErrors("title"), {
          description: tErrors("internal_server_error"),
        });
      }
      await queryClient.invalidateQueries({ queryKey: key });

      return saved;
    },
    [queryClient, t, tErrors, userId],
  );
};

export const NotificationSettingsPanel = ({ userId }: { userId: number }) => {
  const t = useTranslations("core.auth.settings.notifications");
  const { data } = useSuspenseQuery(
    notificationPreferencesQueryOptions({ userId }),
  );
  const { data: session } = useSuspenseQuery(sessionQueryOptions());
  const save = usePreferenceSaver(userId);
  const emailBeforeStopRef = React.useRef<null | Record<
    string,
    NotificationEmailMode
  >>(null);

  // The push column appears once a browser has push.
  const pushShown = data.push.enabled && data.push.devices > 0;
  const types = data.types.map(type => ({
    ...type,
    pushAvailable: type.pushAvailable && pushShown,
  }));

  const setEmail = (on: boolean) => {
    if (on) {
      const emailBeforeStop = emailBeforeStopRef.current;
      void save(
        {
          followEmailEnabled: true,
          types: emailOnPatch(data.types, emailBeforeStop),
        },
        emailBeforeStop
          ? t("channels.email.restored_toast_desc")
          : t("channels.email.on_toast_desc"),
      ).then(saved => {
        if (!saved) emailBeforeStopRef.current ??= emailBeforeStop;
      });
      emailBeforeStopRef.current = null;

      return;
    }

    emailBeforeStopRef.current = emailSnapshot(data.types);
    void save(
      { followEmailEnabled: false, types: emailOffPatch(data.types) },
      t("channels.email.stopped_toast_desc"),
    );
  };

  return (
    <>
      <SettingsPageHeading page="notifications" title={t("title")} />

      <NotificationChannelsGroup
        email={session.user?.email ?? ""}
        emailState={emailChannelState(data.types)}
        onEmailChange={setEmail}
        pushRows={
          data.push.enabled ? (
            <PushRows
              devices={data.push.devices}
              onPreviewsChange={pushPreviews => {
                void save(
                  { pushPreviews },
                  pushPreviews
                    ? t("push_device.previews_on_toast")
                    : t("push_device.previews_off_toast"),
                );
              }}
              previews={data.push.previews}
              userId={userId}
            />
          ) : (
            <PushUnavailableRow />
          )
        }
      />

      <FollowPreferencesCard
        emailAvailable={emailChannelState(data.types) !== "unavailable"}
        followEmailEnabled={data.followEmailEnabled}
        userId={userId}
      />

      <MemberFollowsCard userId={userId} />

      <SettingsGroup
        list={false}
        section="notification-types"
        title={t("types.title")}
      >
        {types.length === 0 ? (
          <EmptyMessage
            illustration="notifications"
            icon={<BellIcon aria-hidden weight="duotone" />}
          >
            {t("types.empty")}
          </EmptyMessage>
        ) : (
          <NotificationTypesTable
            className="-mx-4 sm:-mx-5"
            headClassName="sticky top-29 z-1 sm:top-31 md:top-18"
            onChange={patch => {
              void save({ types: patch });
            }}
            types={types}
          />
        )}
      </SettingsGroup>
    </>
  );
};
