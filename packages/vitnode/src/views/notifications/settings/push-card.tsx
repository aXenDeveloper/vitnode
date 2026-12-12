import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BellOffIcon,
  BellRingIcon,
  EyeOffIcon,
  type LucideIcon,
  MonitorIcon,
  RotateCwIcon,
  SendIcon,
  SmartphoneIcon,
  TabletIcon,
  Trash2Icon,
} from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { BrowserPushSupport } from "@/push/subscribe";

import { DateFormat } from "@/components/date-format";
import { Badge } from "@/components/ui/badge";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  getBrowserPushSubscription,
  readBrowserPushSupport,
  unsubscribeBrowserFromPush,
} from "@/push/subscribe";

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

const DEVICE_ICONS: Record<"desktop" | "mobile" | "tablet", LucideIcon> = {
  desktop: MonitorIcon,
  mobile: SmartphoneIcon,
  tablet: TabletIcon,
};

const Row = ({
  children,
  control,
  Icon,
  labelFor,
  title,
}: {
  children: React.ReactNode;
  control: React.ReactNode;
  Icon: LucideIcon;
  labelFor?: string;
  title: React.ReactNode;
}) => (
  <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5">
    <ItemMedia aria-hidden variant="tile">
      <Icon />
    </ItemMedia>
    <div className="flex min-w-48 flex-1 flex-col gap-0.5">
      {labelFor ? (
        <label
          className="text-foreground w-fit cursor-pointer text-sm font-medium"
          htmlFor={labelFor}
        >
          {title}
        </label>
      ) : (
        <h3 className="text-foreground text-sm font-medium">{title}</h3>
      )}
      <div className="text-muted-foreground text-sm leading-relaxed text-pretty">
        {children}
      </div>
    </div>
    <div className="ms-auto flex shrink-0 flex-wrap items-center gap-2">
      {control}
    </div>
  </li>
);

type BrowserPushState =
  | "loading"
  | "off"
  | "on"
  | Exclude<BrowserPushSupport, "default" | "granted">;

const PushLoadError = ({
  isFetching,
  onRetry,
}: {
  isFetching: boolean;
  onRetry: () => void;
}) => {
  const t = useTranslations("core.auth.settings.notifications.push_device");
  const tErrors = useTranslations("core.global.errors");

  return (
    <FramePanel>
      <Empty role="alert">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <BellOffIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>{t("load_error.title")}</EmptyTitle>
          <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button isLoading={isFetching} onClick={onRetry} variant="outline">
            <RotateCwIcon aria-hidden="true" />
            {tErrors("try_again")}
          </Button>
        </EmptyContent>
      </Empty>
    </FramePanel>
  );
};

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
        <BellRingIcon aria-hidden />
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
        <SendIcon aria-hidden />
        {t("send_test")}
      </Button>
      <Button
        disabled={isTesting}
        isLoading={isTurningOff}
        onClick={onTurnOff}
        size="sm"
        variant="outline"
      >
        <BellOffIcon aria-hidden />
        {t("turn_off")}
      </Button>
    </>
  );
};

/**
 * Push on `/settings/notifications`: turn it on or off in this browser, send
 * a test, choose whether push shows content, and remove other browsers.
 * Rendered only while the site sends push. The permission prompt only ever
 * follows the **Turn on** click.
 */
export const PushNotificationsCard = ({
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
  const titleId = React.useId();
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
    mutationFn: async () => {
      const config = await queryClient.query({
        ...pushConfigQueryOptions({ userId }),
        staleTime: "static",
      });
      if (!config.publicKey) return "unsupported" as const;

      return await enablePushInBrowser(config.publicKey);
    },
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

  const header = (
    <FrameHeader>
      <FrameTitle id={titleId} render={<h2 />}>
        {t("title")}
      </FrameTitle>
      <FrameDescription className="text-pretty">{t("desc")}</FrameDescription>
    </FrameHeader>
  );

  if (subscriptions.isError) {
    return (
      <Frame aria-labelledby={titleId} render={<section />}>
        {header}
        <PushLoadError
          isFetching={subscriptions.isFetching}
          onRetry={() => void subscriptions.refetch()}
        />
      </Frame>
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

  const status = {
    denied: tChannels("push.denied"),
    "ios-install": t("ios_install"),
    loading: t("checking"),
    off: t("off_desc"),
    on: t("on_desc"),
    unsupported: tChannels("push.unsupported"),
  }[state];

  return (
    <Frame
      aria-busy={state === "loading" || undefined}
      aria-labelledby={titleId}
      render={<section />}
    >
      {header}
      <FramePanel render={<ul />}>
        <Row
          control={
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
          }
          Icon={BellRingIcon}
          title={t("this_browser")}
        >
          {status}
        </Row>
        {devices > 0 ? (
          <Row
            control={
              <Switch
                checked={previews}
                id={previewsId}
                onCheckedChange={onPreviewsChange}
              />
            }
            Icon={EyeOffIcon}
            labelFor={previewsId}
            title={t("previews")}
          >
            {previews ? t("previews_on") : t("previews_off")}
          </Row>
        ) : null}
        {others.map(item => (
          <Row
            control={
              <Button
                isLoading={remove.isPending && remove.variables === item.id}
                onClick={() => {
                  remove.mutate(item.id);
                }}
                size="sm"
                variant="ghost"
              >
                <Trash2Icon aria-hidden />
                {t("remove")}
              </Button>
            }
            Icon={DEVICE_ICONS[item.deviceType]}
            key={item.id}
            title={t("device", { browser: item.browser, os: item.os })}
          >
            {t("added")} <DateFormat date={item.createdAt} />
          </Row>
        ))}
      </FramePanel>
    </Frame>
  );
};
