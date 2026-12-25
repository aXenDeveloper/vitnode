import type { UserPresence } from "@vitnode/api/lib/user-presence";

import { InfoIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { UserPresenceStatus } from "@vitnode/core/components/user-presence-status";
import { userProfileHref } from "@vitnode/core/components/user-profile-href";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { userPresenceQueryOptions } from "@vitnode/core/views/presence/presence-query";
import React from "react";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";

import { conversationQueryOptions } from "@/client/queries";
import { useJump } from "@/ui/global/use-jump";
import { useMedia } from "@/ui/global/use-media";
import { ConversationAvatar } from "@/ui/inbox/conversation-avatar";
import { useConversationLabels } from "@/ui/inbox/conversation-label";
import { MuteMenu } from "@/ui/settings/mute-menu";
import { ThreadSkeleton } from "@/ui/thread/states";

import type { SidePane } from "./state";

import { PaneHeader } from "./pane";
import { SidePanel } from "./side-panel";
import { setMessengerView, useMessengerView } from "./state";

const Thread = React.lazy(async () => await import("@/ui/thread/thread"));

const Who = ({
  conversation,
  presence,
}: {
  conversation: Conversation;
  presence: undefined | UserPresence;
}) => {
  const t = useTranslations("@vitnode/chats.group.details");
  const { nameOf } = useConversationLabels();
  const { kind, memberCount, peerId, people } = conversation;
  const peer = peerId === null ? undefined : people[peerId];
  const name = nameOf(conversation, people);

  return (
    <>
      <ConversationAvatar
        conversation={conversation}
        people={people}
        presence={presence}
        size={32}
      />
      <div className="flex min-w-0 flex-col">
        <h2 className="truncate text-sm leading-5 font-semibold">
          {peer ? (
            <HrefLink
              className="hover:underline"
              href={userProfileHref(peer.nameCode)}
            >
              {name}
            </HrefLink>
          ) : (
            name
          )}
        </h2>
        {kind === "group" ? (
          <p className="text-muted-foreground truncate text-xs tabular-nums">
            {t("members_count", { count: memberCount })}
          </p>
        ) : presence ? (
          // One line even at 320px. The avatar already has the dot.
          <p className="truncate text-xs">
            <UserPresenceStatus
              className="inline text-xs *:data-[slot=presence-dot]:hidden"
              presence={presence}
              variant="full"
            />
          </p>
        ) : null}
      </div>
    </>
  );
};

/** One conversation on its page: header, messages, and details or search beside them. */
export const ConversationView = ({
  conversation: loaded,
  onGone,
  viewerId,
}: {
  conversation: Conversation;
  /** The viewer left or deleted it. */
  onGone: () => void;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.pages");
  const conversation =
    useQuery(conversationQueryOptions(viewerId, loaded.id)).data ?? loaded;
  const { kind, peerId } = conversation;
  const presence = useQuery({
    ...userPresenceQueryOptions({ userId: peerId ?? 0, viewerId }),
    enabled: kind === "direct" && peerId !== null,
  }).data;
  const isWide = useMedia("(min-width: 80rem)");
  const { side: wideSide } = useMessengerView();
  // A sheet over the messages opens only when asked, not again for the next chat.
  const [narrowSide, setNarrowSide] = React.useState<null | SidePane>(null);
  const side = isWide ? wideSide : narrowSide;
  const [target, jump] = useJump();
  const setSide = (next: null | SidePane) => {
    if (isWide) setMessengerView({ side: next });
    else setNarrowSide(next);
  };
  const toggle = (pane: SidePane) => () => {
    setSide(side === pane ? null : pane);
  };

  return (
    <>
      <section
        aria-label={t("thread")}
        className="flex min-w-0 flex-1 flex-col"
      >
        <PaneHeader
          actions={
            <>
              <TooltipWithContent text={t("search.open")}>
                <Button
                  aria-label={t("search.open")}
                  aria-pressed={side === "search"}
                  className="pointer-coarse:size-11"
                  onClick={toggle("search")}
                  size="icon-sm"
                  variant={side === "search" ? "secondary" : "ghost"}
                >
                  <MagnifyingGlassIcon aria-hidden="true" />
                </Button>
              </TooltipWithContent>
              <MuteMenu conversation={conversation} />
              <TooltipWithContent text={t("details.open")}>
                <Button
                  aria-label={t("details.open")}
                  aria-pressed={side === "details"}
                  className="pointer-coarse:size-11"
                  onClick={toggle("details")}
                  size="icon-sm"
                  variant={side === "details" ? "secondary" : "ghost"}
                >
                  <InfoIcon aria-hidden="true" weight="duotone" />
                </Button>
              </TooltipWithContent>
            </>
          }
        >
          <Who conversation={conversation} presence={presence} />
        </PaneHeader>
        <div className="flex min-h-0 flex-1 flex-col">
          <React.Suspense fallback={<ThreadSkeleton />}>
            <Thread
              conversationId={conversation.id}
              jumpToSequence={target}
              surface="page"
            />
          </React.Suspense>
        </div>
      </section>
      <SidePanel
        conversationId={conversation.id}
        isWide={isWide}
        onClose={() => {
          setSide(null);
        }}
        onGone={onGone}
        onJump={jump}
        side={side}
        viewerId={viewerId}
      />
    </>
  );
};
