import type { NotificationEmailMode } from "@vitnode/api/lib/notifications/types";

import { BellIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type {
  NotificationPreferencesView,
  NotificationPreferenceTypeView,
} from "@/views/notifications/notifications-query";

import { EmptyMessage } from "@/components/ui/empty";
import {
  SETTINGS_ROW,
  SETTINGS_ROW_BLEED,
  SettingsGroup,
} from "@/views/auth/settings/settings-group";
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
import { NewsletterCard } from "@/views/notifications/settings/newsletter-card";
import {
  PushRows,
  PushUnavailableRow,
} from "@/views/notifications/settings/push-rows";
import { NotificationTypeItem } from "@/views/notifications/settings/type-item";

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
  const [openId, setOpenId] = React.useState<null | string>(null);
  const emailBeforeStopRef = React.useRef<null | Record<
    string,
    NotificationEmailMode
  >>(null);

  // Per-type push switches appear once a browser has push.
  const pushShown = data.push.enabled && data.push.devices > 0;
  const groups = [
    ...data.types
      .map(type => ({
        ...type,
        pushAvailable: type.pushAvailable && pushShown,
      }))
      .reduce((map, type) => {
        const group = map.get(type.category) ?? {
          label: type.categoryLabel,
          types: [],
        };
        group.types.push(type);

        return map.set(type.category, group);
      }, new Map<string, { label: string; types: NotificationPreferenceTypeView[] }>())
      .values(),
  ];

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

      <NewsletterCard subscribed={session.user?.newsletter ?? false} />

      <MemberFollowsCard userId={userId} />

      <SettingsGroup section="notification-types" title={t("types.title")}>
        {groups.length === 0 ? (
          <li className={SETTINGS_ROW}>
            <EmptyMessage
              illustration="notifications"
              icon={<BellIcon aria-hidden weight="duotone" />}
            >
              {t("types.empty")}
            </EmptyMessage>
          </li>
        ) : (
          groups.map(group => (
            <React.Fragment key={group.label}>
              {groups.length > 1 ? (
                <li
                  className={cn(
                    SETTINGS_ROW_BLEED,
                    "bg-muted/40 text-muted-foreground py-2 text-xs font-medium",
                  )}
                >
                  <h3>{group.label}</h3>
                </li>
              ) : null}
              {group.types.map(type => (
                <NotificationTypeItem
                  isOpen={openId === type.id}
                  key={type.id}
                  onChange={patch => {
                    void save({ types: { [type.id]: patch } });
                  }}
                  onToggle={() => {
                    setOpenId(current =>
                      current === type.id ? null : type.id,
                    );
                  }}
                  type={type}
                />
              ))}
            </React.Fragment>
          ))
        )}
      </SettingsGroup>
    </>
  );
};
