import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { PhosphorIcon } from "@/components/ui/phosphor";
import type { BrowserPushSupport } from "@/push/subscribe";

import { DateFormat } from "@/components/date-format";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ArrowClockwiseIcon } from "@/icons/arrow-clockwise";
import { BellRingingIcon } from "@/icons/bell-ringing";
import { BellSlashIcon } from "@/icons/bell-slash";
import { DeviceMobileIcon } from "@/icons/device-mobile";
import { DeviceTabletIcon } from "@/icons/device-tablet";
import { EyeSlashIcon } from "@/icons/eye-slash";
import { MonitorIcon } from "@/icons/monitor";
import { PaperPlaneTiltIcon } from "@/icons/paper-plane-tilt";
import { TrashIcon } from "@/icons/trash";
import {
  getBrowserPushSubscription,
  readBrowserPushSupport,
  unsubscribeBrowserFromPush,
} from "@/push/subscribe";
import { SettingsRow } from "@/views/auth/settings/settings-group";

import { notificationPreferencesQueryKey } from "../notifications-query";
import {
  enablePushInBrowser,
  pushConfigQueryOptions,
  pushQueryRoot,
  pushSubscriptionsQueryOptions,
  removePushSubscriptionInBrowser,
  sendTestPushInBrowser,
} from "../push-query";

const supportListeners = new Set<() => void>();
const subscribeToSupport = (listener: () => void) => {
  supportListeners.add(listener);

  return () => {
    supportListeners.delete(listener);
  };
};
const notifySupport = () => {
  supportListeners.forEach(listener => {
    listener();
  });
};

const DEVICE_ICONS: Record<"desktop" | "mobile" | "tablet", PhosphorIcon> = {
  desktop: MonitorIcon,
  mobile: DeviceMobileIcon,
  tablet: DeviceTabletIcon,
};

type BrowserPushState =
  | "loading"
  | "off"
  | "on"
  | Exclude<BrowserPushSupport, "default" | "granted">;

const ThisBrowserControl = ({
  isTesting,
  isTurningOff,
  isTurningOn,
  onTest,
  onTurnOff,
  onTurnOn,
  state,
}: {
  isTesting: boolean;
  isTurningOff: boolean;
  isTurningOn: boolean;
  onTest: () => void;
  onTurnOff: () => void;
  onTurnOn: () => void;
  state: BrowserPushState;
}) => {
  const t = useTranslations("core.auth.settings.notifications.push_device");
  const tChannels = useTranslations(
    "core.auth.settings.notifications.channels",
  );

  if (state === "loading") {
    return <Skeleton className="h-8 w-24 rounded-md" />;
  }
  if (state === "denied") {
    return <Badge variant="warning">{tChannels("status.blocked")}</Badge>;
  }
  if (state === "ios-install" || state === "unsupported") {
    return <Badge variant="outline">{tChannels("status.unsupported")}</Badge>;
  }
  if (state === "off") {
    return (
      <Button isLoading={isTurningOn} onClick={onTurnOn} size="sm">
        <BellRingingIcon aria-hidden />
        {tChannels("push.enable_short")}
      </Button>
    );
  }

  return (
    <>
      <Button
        disabled={isTurningOn || isTurningOff}
        isLoading={isTesting}
        onClick={onTest}
        size="sm"
        variant="outline"
      >
        <PaperPlaneTiltIcon aria-hidden />
        {t("send_test")}
      </Button>
      <Button
        disabled={isTesting}
        isLoading={isTurningOff}
        onClick={onTurnOff}
        size="sm"
        variant="outline"
      >
        <BellSlashIcon aria-hidden />
        {t("turn_off")}
      </Button>
    </>
  );
};

/**
 * The **Push notifications** row while the site doesn't send push: **Turn on**
 * is disabled and its tooltip says why.
 */
export const PushUnavailableRow = () => {
  const t = useTranslations("core.auth.settings.notifications.push_device");
  const tChannels = useTranslations(
    "core.auth.settings.notifications.channels",
  );

  return (
    <SettingsRow
      description={t("site_off")}
      icon={DeviceMobileIcon}
      label={tChannels("push.title")}
      stacked
    >
      <Button
        disabled
        disabledTooltip={t("site_off_reason")}
        size="sm"
        variant="outline"
      >
        <BellRingingIcon aria-hidden />
        {tChannels("push.enable_short")}
      </Button>
    </SettingsRow>
  );
};

/**
 * The push rows of **How you get notified**: turn push on or off in this
 * browser, send a test, choose whether push shows content, and remove other
 * browsers. Render them only while the site sends push,
 * {@link PushUnavailableRow} otherwise. The permission prompt only ever follows
 * the **Turn on** click.
 */
export const PushRows = ({
  devices,
  onPreviewsChange,
  previews,
  userId,
}: {
  /** How many browsers have push, from the preferences. */
  devices: number;
  onPreviewsChange: (previews: boolean) => void;
  previews: boolean;
  userId: number;
}) => {
  const t = useTranslations("core.auth.settings.notifications.push_device");
  const tChannels = useTranslations(
    "core.auth.settings.notifications.channels",
  );
  const tErrors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const previewsId = React.useId();
  const support = React.useSyncExternalStore<BrowserPushSupport | null>(
    subscribeToSupport,
    readBrowserPushSupport,
    () => null,
  );
  const subscriptions = useQuery(pushSubscriptionsQueryOptions({ userId }));
  const browser = useQuery({
    enabled: support !== null,
    queryFn: async () => (await getBrowserPushSubscription())?.endpoint ?? null,
    queryKey: [...pushQueryRoot(userId), "browser"] as const,
    staleTime: Infinity,
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: pushQueryRoot(userId) }),
      queryClient.invalidateQueries({
        queryKey: notificationPreferencesQueryKey(userId),
      }),
    ]);
  };
  const failed = () => {
    toast.error(tErrors("title"), {
      description: tErrors("internal_server_error"),
    });
  };

  const turnOn = useMutation({
    mutationFn: async () =>
      await enablePushInBrowser(async () => {
        const config = await queryClient.query({
          ...pushConfigQueryOptions({ userId }),
          staleTime: "static",
        });

        return config.publicKey;
      }),
    onError: failed,
    onSettled: async () => {
      notifySupport();
      await refresh();
    },
    onSuccess: result => {
      if (result === "granted") {
        toast.success(tChannels("push.enabled_toast"), {
          description: tChannels("push.enabled_toast_desc"),
        });
      }
    },
  });
  const current = subscriptions.data?.filter(item => item.current) ?? [];
  const turnOff = useMutation({
    mutationFn: async () => {
      await unsubscribeBrowserFromPush();
      await Promise.all(
        current.map(
          async item => await removePushSubscriptionInBrowser(item.id),
        ),
      );
    },
    onError: failed,
    onSettled: refresh,
    onSuccess: () => {
      toast.success(t("off_toast"), { description: t("off_toast_desc") });
    },
  });
  const test = useMutation({
    mutationFn: sendTestPushInBrowser,
    onError: failed,
    onSuccess: async result => {
      if (result.sent > 0) {
        toast.success(t("test_toast"), { description: t("test_toast_desc") });

        return;
      }
      toast.error(t("test_failed"), { description: t("test_failed_desc") });
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: removePushSubscriptionInBrowser,
    onError: failed,
    onSettled: refresh,
    onSuccess: () => {
      toast.success(t("removed_toast"), {
        description: t("removed_toast_desc"),
      });
    },
  });

  if (subscriptions.isLoadingError) {
    return (
      <SettingsRow
        description={
          <span role="alert">
            {t("load_error.title")}. {t("load_error.desc")}
          </span>
        }
        icon={DeviceMobileIcon}
        label={tChannels("push.title")}
        stacked
      >
        <Button
          isLoading={subscriptions.isFetching}
          onClick={() => void subscriptions.refetch()}
          size="sm"
          variant="outline"
        >
          <ArrowClockwiseIcon aria-hidden />
          {tErrors("try_again")}
        </Button>
      </SettingsRow>
    );
  }

  let state: BrowserPushState =
    browser.data && current.length > 0 ? "on" : "off";
  if (support === null || subscriptions.isPending || browser.isPending) {
    state = "loading";
  } else if (support !== "default" && support !== "granted") {
    state = support;
  }
  const others = subscriptions.data?.filter(item => !item.current) ?? [];

  // The button already says on or off, so the text only changes for a problem.
  const description = {
    denied: tChannels("push.denied"),
    "ios-install": t("ios_install"),
    loading: tChannels("push.desc"),
    off: tChannels("push.desc"),
    on: tChannels("push.desc"),
    unsupported: tChannels("push.unsupported"),
  }[state];

  return (
    <>
      {subscriptions.isRefetchError ? (
        <li className="py-3">
          <Alert variant="warning">
            <AlertTitle>{t("refresh_error.title")}</AlertTitle>
            <AlertDescription>{t("refresh_error.desc")}</AlertDescription>
            <div>
              <Button
                isLoading={subscriptions.isFetching}
                onClick={() => void subscriptions.refetch()}
                size="sm"
                variant="outline"
              >
                <ArrowClockwiseIcon aria-hidden />
                {tErrors("try_again")}
              </Button>
            </div>
          </Alert>
        </li>
      ) : null}
      <SettingsRow
        aria-busy={state === "loading" || undefined}
        description={description}
        icon={DeviceMobileIcon}
        label={tChannels("push.title")}
        stacked
      >
        <ThisBrowserControl
          isTesting={test.isPending}
          isTurningOff={turnOff.isPending}
          isTurningOn={turnOn.isPending}
          onTest={() => {
            test.mutate();
          }}
          onTurnOff={() => {
            turnOff.mutate();
          }}
          onTurnOn={() => {
            turnOn.mutate();
          }}
          state={state}
        />
      </SettingsRow>
      {devices > 0 ? (
        <SettingsRow
          description={previews ? t("previews_on") : t("previews_off")}
          icon={EyeSlashIcon}
          label={t("previews")}
          labelFor={previewsId}
        >
          <Switch
            checked={previews}
            id={previewsId}
            onCheckedChange={onPreviewsChange}
          />
        </SettingsRow>
      ) : null}
      {others.map(item => (
        <SettingsRow
          description={
            <>
              {t("added")} <DateFormat date={item.createdAt} />
            </>
          }
          icon={DEVICE_ICONS[item.deviceType]}
          key={item.id}
          label={t("device", { browser: item.browser, os: item.os })}
        >
          <Button
            isLoading={remove.isPending && remove.variables === item.id}
            onClick={() => {
              remove.mutate(item.id);
            }}
            size="sm"
            variant="ghost"
          >
            <TrashIcon aria-hidden />
            {t("remove")}
          </Button>
        </SettingsRow>
      ))}
    </>
  );
};
