import type { FollowPreferences } from "@vitnode/api/lib/notifications/follow";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { NOTIFICATION_EMAIL_MODES } from "@vitnode/api/lib/notifications/types";
import {
  BellRingIcon,
  type LucideIcon,
  MailIcon,
  MessageSquarePlusIcon,
  RotateCwIcon,
  UserRoundPlusIcon,
} from "lucide-react";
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
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/ui/frame";
import { ItemMedia } from "@/components/ui/item";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";

import { updateFollowPreferencesInBrowser } from "../notifications-actions";
import {
  followPreferencesQueryKey,
  followPreferencesQueryOptions,
} from "../notifications-query";

const Row = ({
  children,
  control,
  controlId,
  Icon,
  title,
}: {
  children: React.ReactNode;
  control: React.ReactNode;
  controlId: string;
  Icon: LucideIcon;
  title: string;
}) => (
  // Wraps instead of squeezing: a wide control (a select) that leaves the text
  // under 12rem moves to its own line on phones.
  <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5">
    <ItemMedia aria-hidden variant="tile">
      <Icon />
    </ItemMedia>
    <div className="flex min-w-48 flex-1 flex-col gap-0.5">
      <label
        className="text-foreground w-fit cursor-pointer text-sm font-medium"
        htmlFor={controlId}
      >
        {title}
      </label>
      <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
        {children}
      </p>
    </div>
    <div className="ms-auto flex shrink-0 items-center">{control}</div>
  </li>
);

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
  const titleId = React.useId();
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

  const header = (
    <FrameHeader>
      <FrameTitle id={titleId} render={<h2 />}>
        {t("follow.title")}
      </FrameTitle>
      <FrameDescription className="text-pretty">
        {t("follow.desc")}
      </FrameDescription>
    </FrameHeader>
  );

  if (query.isPending) {
    return (
      <Frame aria-busy="true" aria-labelledby={titleId} render={<section />}>
        {header}
        <FramePanel>
          <span className="sr-only" role="status">
            {t("follow.title")}
          </span>
          {[0, 1, 2].map(index => (
            <div className="flex items-center gap-4 px-4 py-3.5" key={index}>
              <Skeleton className="size-9 rounded-md" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 w-64 max-w-full" />
              </div>
              <Skeleton className="h-5 w-9 rounded-full" />
            </div>
          ))}
        </FramePanel>
      </Frame>
    );
  }

  if (query.isError) {
    return (
      <Frame aria-labelledby={titleId} render={<section />}>
        {header}
        <FramePanel>
          <Empty role="alert">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BellRingIcon aria-hidden="true" />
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
                <RotateCwIcon aria-hidden="true" />
                {tErrors("try_again")}
              </Button>
            </EmptyContent>
          </Empty>
        </FramePanel>
      </Frame>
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
    <Frame aria-labelledby={titleId} render={<section />}>
      {header}
      <FramePanel render={<ul />}>
        <Row
          control={
            <Switch
              checked={value.autoFollowOnReply}
              disabled={mutation.isPending}
              id={autoId}
              onCheckedChange={autoFollowOnReply => {
                save({ autoFollowOnReply });
              }}
            />
          }
          controlId={autoId}
          Icon={MessageSquarePlusIcon}
          title={t("follow.auto_follow")}
        >
          {t("follow.auto_follow_desc")}
        </Row>
        <Row
          control={
            <Switch
              checked={value.defaultDelivery.inApp}
              disabled={mutation.isPending}
              id={inAppId}
              onCheckedChange={inApp => {
                save({ defaultDelivery: { ...value.defaultDelivery, inApp } });
              }}
            />
          }
          controlId={inAppId}
          Icon={UserRoundPlusIcon}
          title={t("follow.in_app")}
        >
          {t("follow.in_app_desc")}
        </Row>
        <Row
          control={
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
          }
          controlId={emailId}
          Icon={MailIcon}
          title={t("follow.email")}
        >
          {emailAvailable
            ? t("follow.email_desc")
            : t("channels.email.unavailable")}
        </Row>
      </FramePanel>
      {emailAvailable && !followEmailEnabled ? (
        <div className="p-4 pt-0">
          <Alert variant="warning">
            <MailIcon aria-hidden="true" />
            <AlertDescription className="text-pretty">
              {t("follow.email_muted")}
            </AlertDescription>
          </Alert>
        </div>
      ) : null}
    </Frame>
  );
};
