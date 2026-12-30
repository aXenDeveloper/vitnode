import { useQuery } from "@tanstack/react-query";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";
import React from "react";

import type { ConversationKind } from "@/contract/values";

import { isGone } from "@/client/api";
import { registerSurface } from "@/client/focus";
import { useIsRevoked } from "@/client/live-store";
import { conversationQueryOptions } from "@/client/queries";
import { useIsBound, useViewerId } from "@/client/viewer";

import type { NewThreadProps } from "./new-thread";

import { NewThreadView } from "./new-thread";
import { clearOutbox, outboxKey } from "./outbox";
import { ThreadGone, ThreadLoadError, ThreadSkeleton } from "./states";
import { ThreadView } from "./thread-view";

const NAMESPACES = [
  "core.global",
  "@vitnode/chats.thread",
  "@vitnode/chats.composer",
  "@vitnode/chats.ai",
  "@vitnode/chats.errors",
] as const;

/** Where a thread is shown. */
export type ThreadSurface = "dock" | "page" | "panel" | "widget";

export interface ThreadProps {
  /** Puts the cursor in the composer on open. Never on touch, where it opens the keyboard. */
  autoFocus?: boolean;
  conversationId: number;
  /** Shown above the history, whatever state it is in. */
  header?: React.ReactNode;
  /** Opens at this message and marks it. A new value jumps again. */
  jumpToSequence?: number;
  surface: ThreadSurface;
}

const ThreadStrings = ({ children }: { children: React.ReactNode }) => (
  <React.Suspense fallback={<ThreadSkeleton />}>
    <RouteMessages inherit namespaces={NAMESPACES}>
      {children}
    </RouteMessages>
  </React.Suspense>
);

/** Tells the rest of chats that this conversation is open on screen. */
const useSurface = (
  conversationId: number,
  kind: ConversationKind | undefined,
) => {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const element = ref.current;
    if (!element || !kind) return;

    return registerSurface({ conversationId, element, kind });
  }, [conversationId, kind]);

  return ref;
};

const ThreadBody = ({
  autoFocus,
  conversationId,
  header,
  jumpToSequence,
  surface,
  viewerId,
}: ThreadProps & { viewerId: number }) => {
  const isRevoked = useIsRevoked(conversationId);
  const query = useQuery({
    ...conversationQueryOptions(viewerId, conversationId),
    enabled: !isRevoked,
  });
  const isUnavailable = isRevoked || isGone(query.error);
  const conversation = isUnavailable ? undefined : query.data;
  const ref = useSurface(conversationId, conversation?.kind);

  React.useEffect(() => {
    if (isUnavailable) clearOutbox(outboxKey(viewerId, conversationId));
  }, [conversationId, isUnavailable, viewerId]);

  return (
    <div
      className="bg-card text-card-foreground flex h-full min-h-0 min-w-0 flex-1 flex-col outline-none"
      data-surface={surface}
      ref={ref}
      tabIndex={-1}
    >
      {header}
      {isUnavailable ? (
        <ThreadGone />
      ) : conversation ? (
        <ThreadView
          autoFocus={autoFocus ?? false}
          conversation={conversation}
          jumpToSequence={jumpToSequence}
          key={conversationId}
          viewerId={viewerId}
        />
      ) : query.isError ? (
        <ThreadLoadError
          isRetrying={query.isFetching}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <ThreadSkeleton />
      )}
    </div>
  );
};

/** Renders with the signed-in member's id once nothing of another account is left. */
const ForViewer = ({
  children,
}: {
  children: (viewerId: number) => React.ReactNode;
}): React.ReactNode => {
  const viewerId = useViewerId();
  const isBound = useIsBound(viewerId ?? 0);

  return viewerId !== null && isBound ? children(viewerId) : <ThreadSkeleton />;
};

/**
 * One conversation, complete: history, composer, read tracking, translation and
 * summary. It fills its parent, which gives it a height, and loads its own
 * strings. The same component serves every surface.
 */
const Thread = (props: ThreadProps) => (
  <ThreadStrings>
    <ForViewer>
      {viewerId => <ThreadBody {...props} key={viewerId} viewerId={viewerId} />}
    </ForViewer>
  </ThreadStrings>
);

/** The first message to a member. Nothing exists on the server before it is sent. */
export const NewThread = (props: NewThreadProps) => (
  <ThreadStrings>
    <ForViewer>
      {viewerId => (
        <NewThreadView
          {...props}
          key={`${viewerId}:${props.userId}`}
          viewerId={viewerId}
        />
      )}
    </ForViewer>
  </ThreadStrings>
);

export default Thread;
