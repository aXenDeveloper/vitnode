import {
  ChatsCircleIcon,
  EyeSlashIcon,
  PowerIcon,
  UsersIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { LoadErrorEmpty } from "@vitnode/core/views/error/load-error";
import React from "react";
import { useTranslations } from "use-intl";

import { useGlobalRoom } from "@/client/global-room";
import {
  globalChatQueryOptions,
  globalParticipantsQueryOptions,
  useViewerProfile,
} from "@/client/queries";
import { useViewerId } from "@/client/viewer";
import { MuteMenu } from "@/ui/settings/mute-menu";

import { GlobalNotice } from "./notice";
import { Participants } from "./participants";
import { ResponsivePopup } from "./responsive-popup";
import { useJump } from "./use-jump";

const Thread = React.lazy(async () => await import("@/ui/thread/thread"));

const ThreadSkeleton = () => {
  const t = useTranslations("@vitnode/chats.global");

  return (
    <div className="flex h-full flex-col justify-end gap-4 p-4" role="status">
      <span className="sr-only">{t("loading")}</span>
      {["w-3/5", "w-2/5", "w-3/4", "w-1/2"].map(width => (
        <div className="flex items-end gap-2" key={width}>
          <Skeleton className="size-7 rounded-full" />
          <Skeleton className={`h-10 rounded-2xl ${width}`} />
        </div>
      ))}
      <Skeleton className="mt-2 h-10 w-full rounded-lg" />
    </div>
  );
};

const Unavailable = ({ reason }: { reason: "not_allowed" | "off" }) => {
  const t = useTranslations("@vitnode/chats.global");
  const Icon = reason === "off" ? PowerIcon : EyeSlashIcon;

  return (
    <Empty className="h-full">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden="true" weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t(`${reason}.title`)}</EmptyTitle>
        <EmptyDescription>{t(`${reason}.desc`)}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
};

const ParticipantsButton = ({ canSilence }: { canSilence: boolean }) => {
  const t = useTranslations("@vitnode/chats.global");
  const viewerId = useViewerId() ?? 0;
  const online =
    useQuery(globalParticipantsQueryOptions(viewerId)).data?.onlineIds.length ??
    0;

  return (
    <ResponsivePopup
      description={t("participants.desc")}
      title={t("participants.title")}
      tooltip={t("participants.open")}
      trigger={
        <Button
          aria-label={
            online > 0
              ? `${t("participants.open")}, ${t("online", { count: online })}`
              : t("participants.open")
          }
          className="tabular-nums"
          size="sm"
          variant="ghost"
        >
          <UsersIcon aria-hidden="true" weight="duotone" />
          {online > 0 ? online : null}
        </Button>
      }
    >
      {() => <Participants canSilence={canSilence} />}
    </ResponsivePopup>
  );
};

/**
 * The global chat itself, for the panel and the page widget. Follows its live
 * events only while mounted, and shows no read receipts or reader counts. Fills
 * its parent, which gives it a height.
 */
export const GlobalChat = ({
  autoFocus,
  controls,
  surface,
  title,
}: {
  autoFocus?: boolean;
  /** Buttons of the surface around it, at the end of the header. */
  controls?: React.ReactNode;
  surface: "panel" | "widget";
  title?: React.ReactNode;
}) => {
  const t = useTranslations("@vitnode/chats.global");
  const viewerId = useViewerId() ?? 0;
  const profileQuery = useViewerProfile();
  const profile = profileQuery.data;
  const query = useQuery(globalChatQueryOptions(viewerId));
  const [target, jump] = useJump();
  const isOff = profile
    ? !profile.settings.globalEnabled
    : query.data?.conversation === null;
  const canRead = profile?.limits.canReadGlobal ?? true;
  // Only the profile knows whether the chat is on, so nothing starts before it.
  const isKnown = profile !== undefined || profileQuery.isError;
  const conversation =
    isOff || !canRead || !isKnown ? null : query.data?.conversation;
  useGlobalRoom(Boolean(conversation));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-1 border-b ps-3 pe-1.5">
        <h2 className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold">
          <ChatsCircleIcon
            aria-hidden="true"
            className="text-muted-foreground size-4 shrink-0"
            weight="duotone"
          />
          <span className="truncate">{title ?? t("title")}</span>
        </h2>
        {conversation ? (
          <>
            <ParticipantsButton
              canSilence={profile?.limits.canSilenceGlobal ?? false}
            />
            <MuteMenu conversation={conversation} />
          </>
        ) : null}
        {controls}
      </header>
      {conversation ? (
        <GlobalNotice
          conversation={conversation}
          onJump={jump}
          slowModeSeconds={profile?.settings.globalSlowModeSeconds ?? 0}
        />
      ) : null}
      <div className="min-h-0 flex-1">
        {isOff ? (
          <Unavailable reason="off" />
        ) : !canRead ? (
          <Unavailable reason="not_allowed" />
        ) : conversation ? (
          <React.Suspense fallback={<ThreadSkeleton />}>
            <Thread
              autoFocus={autoFocus}
              conversationId={conversation.id}
              jumpToSequence={target}
              surface={surface}
            />
          </React.Suspense>
        ) : query.isError ? (
          <LoadErrorEmpty
            description={t("load_error.desc")}
            icon={<ChatsCircleIcon aria-hidden="true" weight="duotone" />}
            retry={{
              isLoading: query.isFetching,
              label: t("load_error.retry"),
              onClick: () => void query.refetch(),
              size: "sm",
            }}
            title={t("load_error.title")}
          />
        ) : query.data && isKnown ? (
          <Unavailable reason="off" />
        ) : (
          <ThreadSkeleton />
        )}
      </div>
    </div>
  );
};
