import {
  ArrowClockwiseIcon,
  ChatSlashIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { CatchBoundary } from "@tanstack/react-router";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { DockWindow } from "@/client/dock-store";

import { contactStateQueryOptions } from "@/client/queries";

const loadThread = async () => await import("../thread/thread");
const Thread = React.lazy(loadThread);
const NewThread = React.lazy(async () => ({
  default: (await loadThread()).NewThread,
}));

/** The code of a thread, before a window needs it. */
export const preloadThread = (): void => {
  // The window that needs it reports a failure and tries again.
  loadThread().catch(() => undefined);
};

/** A thread's shape while its code loads. */
const ThreadSkeleton = () => {
  const t = useTranslations("@vitnode/chats.dock");

  return (
    <div
      aria-busy="true"
      className="flex min-h-0 flex-1 flex-col justify-end gap-3 p-3"
      role="status"
    >
      <span className="sr-only">{t("loading")}</span>
      {["w-2/5", "w-3/5", "ms-auto w-1/2", "w-2/3"].map(width => (
        <Skeleton className={cn("h-9 rounded-xl", width)} key={width} />
      ))}
      <Skeleton className="mt-1 h-10 w-full" />
    </div>
  );
};

const Notice = ({
  action,
  desc,
  icon,
  title,
}: {
  action?: React.ReactNode;
  desc: string;
  icon: React.ReactNode;
  title: string;
}) => (
  <Empty className="flex-1 p-6" role="alert">
    <EmptyHeader>
      <EmptyMedia variant="icon">{icon}</EmptyMedia>
      <EmptyTitle>{title}</EmptyTitle>
      <EmptyDescription>{desc}</EmptyDescription>
    </EmptyHeader>
    {action ? <EmptyContent>{action}</EmptyContent> : null}
  </Empty>
);

const Failed = ({
  isLoading = false,
  onRetry,
}: {
  isLoading?: boolean;
  onRetry: () => void;
}) => {
  const t = useTranslations("@vitnode/chats.dock.failed");

  return (
    <Notice
      action={
        <Button
          isLoading={isLoading}
          onClick={onRetry}
          size="sm"
          variant="outline"
        >
          <ArrowClockwiseIcon aria-hidden="true" />
          {t("retry")}
        </Button>
      }
      desc={t("desc")}
      icon={<WarningIcon aria-hidden="true" weight="duotone" />}
      title={t("title")}
    />
  );
};

/** Writing to a member: with a conversation already there, that one opens instead. */
const MemberThread = ({
  onConversation,
  person,
  userId,
  viewerId,
}: {
  onConversation: (conversationId: number) => void;
  person: DockWindow["person"];
  userId: number;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.dock.unavailable");
  const query = useQuery(contactStateQueryOptions(viewerId, userId));
  const existing = query.data?.conversationId ?? null;
  const opened = React.useRef(false);
  React.useEffect(() => {
    if (existing === null || opened.current) return;
    opened.current = true;
    onConversation(existing);
  }, [existing, onConversation]);

  if (query.isPending || existing !== null) return <ThreadSkeleton />;
  if (!query.data) {
    return (
      <Failed
        isLoading={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (query.data.state === "unavailable") {
    return (
      <Notice
        desc={t("desc")}
        icon={<ChatSlashIcon aria-hidden="true" weight="duotone" />}
        title={t("title")}
      />
    );
  }

  return (
    <NewThread
      onCreated={conversation => onConversation(conversation.id)}
      person={person}
      userId={userId}
    />
  );
};

/** What a window holds under its header: the thread, or why there is none. */
export const WindowBody = ({
  autoFocus,
  isGone,
  onClose,
  onConversation,
  viewerId,
  window: { conversationId, memberId, person },
}: {
  autoFocus: boolean;
  isGone: boolean;
  onClose: () => void;
  /** A member's window turned out to have, or just got, a conversation. */
  onConversation: (conversationId: number) => void;
  viewerId: number;
  window: DockWindow;
}) => {
  const t = useTranslations("@vitnode/chats.dock.gone");

  if (isGone) {
    return (
      <Notice
        action={
          <Button onClick={onClose} size="sm" variant="outline">
            <XIcon aria-hidden="true" />
            {t("close")}
          </Button>
        }
        desc={t("desc")}
        icon={<ChatSlashIcon aria-hidden="true" weight="duotone" />}
        title={t("title")}
      />
    );
  }

  return (
    <CatchBoundary
      errorComponent={({ reset }) => <Failed onRetry={reset} />}
      getResetKey={() => conversationId ?? `member:${memberId}`}
    >
      <React.Suspense fallback={<ThreadSkeleton />}>
        {conversationId === null ? (
          <MemberThread
            onConversation={onConversation}
            person={person}
            userId={memberId ?? 0}
            viewerId={viewerId}
          />
        ) : (
          <Thread
            autoFocus={autoFocus}
            conversationId={conversationId}
            key={conversationId}
            surface="dock"
          />
        )}
      </React.Suspense>
    </CatchBoundary>
  );
};
