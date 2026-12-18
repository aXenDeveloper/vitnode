import type { FollowPreferences } from "@vitnode/api/lib/notifications/follow";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { NOTIFICATION_EMAIL_MODES } from "@vitnode/api/lib/notifications/types";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ArrowClockwiseIcon } from "@/icons/arrow-clockwise";
import { BellRingingIcon } from "@/icons/bell-ringing";
import { ChatCircleIcon } from "@/icons/chat-circle";
import { EnvelopeIcon } from "@/icons/envelope";
import {
  SETTINGS_ROW,
  SettingsGroup,
  SettingsRow,
} from "@/views/auth/settings/settings-group";

import { updateFollowPreferencesInBrowser } from "../notifications-actions";
import {
  followPreferencesQueryKey,
  followPreferencesQueryOptions,
} from "../notifications-query";

/**
 * The account follow defaults on `/settings/notifications`: whether a reply
 * follows its topic or article, and how a new follow delivers. Saves each
 * change at once, like the rest of the page. Existing follows keep theirs.
 */
export const FollowPreferencesCard = ({
  emailAvailable,
  followEmailEnabled,
  userId,
}: {
  /** Whether the site sends notification email at all. */
  emailAvailable: boolean;
  /** `false` while the email switch above mutes follow email. */
  followEmailEnabled: boolean;
  userId: number;
}) => {
  const t = useTranslations("core.auth.settings.notifications");
  const tErrors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const query = useQuery(followPreferencesQueryOptions({ userId }));
  const autoId = React.useId();
  const inAppId = React.useId();
  const emailId = React.useId();
  const key = followPreferencesQueryKey(userId);

  const mutation = useMutation({
    mutationFn: updateFollowPreferencesInBrowser,
    onError: () => {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });
    },
    onSuccess: saved => {
      queryClient.setQueryData(key, saved);
      toast.success(t("saved"), { description: t("follow.saved_desc") });
    },
  });

  const group = {
    description: t("follow.desc"),
    section: "following",
    title: t("follow.title"),
  };

  if (query.isPending) {
    return (
      <SettingsGroup aria-busy="true" {...group}>
        <li className="sr-only" role="status">
          {t("follow.title")}
        </li>
        {[0, 1, 2].map(index => (
          <li className={SETTINGS_ROW} key={index}>
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-5 w-64 max-w-full" />
            </div>
            <Skeleton className="h-5 w-9 rounded-full" />
          </li>
        ))}
      </SettingsGroup>
    );
  }

  if (query.isError) {
    return (
      <SettingsGroup {...group} list={false}>
        <Empty role="alert">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BellRingingIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{t("follow.load_error.title")}</EmptyTitle>
            <EmptyDescription>{t("follow.load_error.desc")}</EmptyDescription>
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
      </SettingsGroup>
    );
  }

  const value = mutation.isPending ? mutation.variables : query.data;
  const save = (patch: Partial<FollowPreferences>) => {
    mutation.mutate({
      autoFollowOnReply: value.autoFollowOnReply,
      defaultDelivery: value.defaultDelivery,
      ...patch,
    });
  };

  return (
    <SettingsGroup
      {...group}
      footer={
        emailAvailable && !followEmailEnabled ? (
          <Alert variant="warning">
            <EnvelopeIcon aria-hidden="true" />
            <AlertDescription className="text-pretty">
              {t("follow.email_muted")}
            </AlertDescription>
          </Alert>
        ) : undefined
      }
    >
      <SettingsRow
        description={t("follow.auto_follow_desc")}
        icon={ChatCircleIcon}
        label={t("follow.auto_follow")}
        labelFor={autoId}
      >
        <Switch
          checked={value.autoFollowOnReply}
          disabled={mutation.isPending}
          id={autoId}
          onCheckedChange={autoFollowOnReply => {
            save({ autoFollowOnReply });
          }}
        />
      </SettingsRow>
      <SettingsRow
        description={t("follow.in_app_desc")}
        icon={BellRingingIcon}
        label={t("follow.in_app")}
        labelFor={inAppId}
      >
        <Switch
          checked={value.defaultDelivery.inApp}
          disabled={mutation.isPending}
          id={inAppId}
          onCheckedChange={inApp => {
            save({ defaultDelivery: { ...value.defaultDelivery, inApp } });
          }}
        />
      </SettingsRow>
      <SettingsRow
        description={
          emailAvailable
            ? t("follow.email_desc")
            : t("channels.email.unavailable")
        }
        icon={EnvelopeIcon}
        label={t("follow.email")}
        labelFor={emailId}
        stacked
      >
        <NativeSelect
          className="w-40 text-base pointer-fine:text-sm"
          disabled={mutation.isPending || !emailAvailable}
          id={emailId}
          onChange={event => {
            const email = NOTIFICATION_EMAIL_MODES.find(
              mode => mode === event.target.value,
            );
            if (email) {
              save({
                defaultDelivery: { ...value.defaultDelivery, email },
              });
            }
          }}
          size="sm"
          value={value.defaultDelivery.email}
        >
          {NOTIFICATION_EMAIL_MODES.map(mode => (
            <NativeSelectOption key={mode} value={mode}>
              {t(`email_modes.${mode}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </SettingsRow>
    </SettingsGroup>
  );
};
