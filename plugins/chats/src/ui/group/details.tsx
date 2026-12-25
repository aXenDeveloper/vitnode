import { InfoIcon, XIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@vitnode/core/components/ui/tabs";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { UserPresenceStatus } from "@vitnode/core/components/user-presence-status";
import { LoadErrorEmpty } from "@vitnode/core/views/error/load-error";
import { userPresenceQueryOptions } from "@vitnode/core/views/presence/presence-query";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";

import { isGone } from "@/client/api";
import { conversationQueryOptions } from "@/client/queries";
import { useViewerId } from "@/client/viewer";
import { ConversationAvatar } from "@/ui/inbox/conversation-avatar";
import { useConversationLabels } from "@/ui/inbox/conversation-label";

import { AboutTab } from "./about-tab";
import { MembersTab } from "./members-tab";
import { PinsTab } from "./pins-tab";
import { SharedTab } from "./shared-tab";

/** Namespaces the pane renders with, beside those of the page around it. */
export const DETAILS_NAMESPACES = [
  "@vitnode/chats.group",
  "@vitnode/chats.inbox",
  "@vitnode/chats.settings",
  "@vitnode/chats.errors",
];

const PeerPresence = ({ userId }: { userId: number }) => {
  const viewerId = useViewerId();
  const query = useQuery(userPresenceQueryOptions({ userId, viewerId }));

  return query.data ? (
    <UserPresenceStatus presence={query.data} variant="full" />
  ) : null;
};

const Header = ({ conversation }: { conversation: Conversation }) => {
  const t = useTranslations("@vitnode/chats.group.details");
  const { nameOf } = useConversationLabels();
  const { kind, maxMembers, memberCount, peerId, people } = conversation;

  return (
    <div className="flex flex-col items-center gap-1 px-4 pb-4 text-center">
      <ConversationAvatar
        className="mb-2"
        conversation={conversation}
        people={people}
        size={72}
      />
      <p className="max-w-full text-base font-semibold text-balance wrap-anywhere">
        {nameOf(conversation, people)}
      </p>
      {kind === "direct" && peerId !== null && people[peerId] ? (
        <PeerPresence userId={peerId} />
      ) : null}
      {kind === "group" ? (
        <p className="text-muted-foreground text-sm tabular-nums">
          {maxMembers === null
            ? t("members_count", { count: memberCount })
            : t("capacity", { count: memberCount, max: maxMembers })}
        </p>
      ) : null}
    </div>
  );
};

/**
 * Everything about a conversation beside its messages: notifications, members,
 * pins and shared files. Fills its parent, which gives it a height.
 */
const ConversationDetails = ({
  conversationId,
  onClose,
  onGone,
  onJump,
}: {
  conversationId: number;
  /** Renders a close button; leave out inside a drawer, which has its own way out. */
  onClose?: () => void;
  /** The viewer left or deleted it. */
  onGone: () => void;
  onJump: (sequence: number) => void;
}) => {
  const t = useTranslations("@vitnode/chats.group.details");
  const viewerId = useViewerId() ?? 0;
  const query = useQuery(conversationQueryOptions(viewerId, conversationId));
  const conversation = query.data;
  const isGroup = conversation?.kind === "group";

  return (
    <div className="flex h-full min-h-0 flex-col">
      {onClose ? (
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b ps-4 pe-2">
          <h2 className="truncate text-sm font-semibold">{t("title")}</h2>
          <TooltipWithContent text={t("close")}>
            <Button
              aria-label={t("close")}
              className="pointer-coarse:size-11"
              onClick={onClose}
              size="icon-sm"
              variant="ghost"
            >
              <XIcon aria-hidden="true" />
            </Button>
          </TooltipWithContent>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {conversation ? (
          <>
            <Header conversation={conversation} />
            <Tabs
              className="gap-4 px-4"
              defaultValue="about"
              key={conversation.id}
            >
              <TabsList className="w-full">
                <TabsTrigger className="flex-auto px-2" value="about">
                  {t("tab.about")}
                </TabsTrigger>
                {isGroup ? (
                  <TabsTrigger className="flex-auto px-2" value="members">
                    {t("tab.members")}
                  </TabsTrigger>
                ) : null}
                <TabsTrigger className="flex-auto px-2" value="pins">
                  {t("tab.pins")}
                </TabsTrigger>
                <TabsTrigger className="flex-auto px-2" value="shared">
                  {t("tab.shared")}
                </TabsTrigger>
              </TabsList>
              <div className="relative">
                <TabsContent value="about">
                  <AboutTab conversation={conversation} onGone={onGone} />
                </TabsContent>
                {isGroup ? (
                  <TabsContent value="members">
                    <MembersTab conversation={conversation} />
                  </TabsContent>
                ) : null}
                <TabsContent value="pins">
                  <PinsTab conversation={conversation} onJump={onJump} />
                </TabsContent>
                <TabsContent value="shared">
                  <SharedTab conversationId={conversation.id} onJump={onJump} />
                </TabsContent>
              </div>
            </Tabs>
          </>
        ) : query.isError ? (
          <LoadErrorEmpty
            description={t("load_error.desc")}
            icon={<InfoIcon aria-hidden="true" weight="duotone" />}
            retry={
              isGone(query.error)
                ? undefined
                : {
                    isLoading: query.isFetching,
                    label: t("load_error.retry"),
                    onClick: () => void query.refetch(),
                    size: "sm",
                  }
            }
            title={t("load_error.title")}
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex flex-col items-center gap-3 px-4"
          >
            <Skeleton className="size-18 rounded-full" />
            <Skeleton className="h-5 w-36" />
            <Skeleton className="mt-3 h-9 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}
      </div>
    </div>
  );
};

export default ConversationDetails;
