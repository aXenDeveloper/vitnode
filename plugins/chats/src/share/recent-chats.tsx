import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useTranslations } from "use-intl";

import type { ConversationSummary } from "@/contract/conversations";

import { inboxQueryOptions, peopleOf } from "@/client/queries";
import { LoadMore, PartError, PeopleSkeleton } from "@/ui/group/load-state";
import { ConversationAvatar } from "@/ui/inbox/conversation-avatar";
import { useConversationLabels } from "@/ui/inbox/conversation-label";

const canReceive = (
  conversation: ConversationSummary,
  people: Record<number, ContentPublicPerson>,
): boolean =>
  conversation.kind === "group" ||
  (conversation.kind === "direct" &&
    conversation.status === "open" &&
    conversation.peerId !== null &&
    conversation.peerId in people);

/** The viewer's open chats matching `search`, newest first, as buttons. */
export const RecentChats = ({
  onPick,
  search,
  viewerId,
}: {
  onPick: (conversationId: number) => void;
  search: string;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.share");
  const { nameOf } = useConversationLabels();
  const query = useInfiniteQuery({
    ...inboxQueryOptions({ filter: "all", search, viewerId }),
    placeholderData: search ? keepPreviousData : undefined,
  });

  if (query.isPending) {
    return (
      <div aria-busy="true" className="px-2">
        <PeopleSkeleton rows={3} />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="px-2">
        <PartError
          isRetrying={query.isFetching}
          onRetry={() => void query.refetch()}
          text={t("error")}
        />
      </div>
    );
  }
  const people = peopleOf(query.data.pages);
  const conversations = query.data.pages
    .flatMap(page => page.conversations)
    .filter(item => canReceive(item, people));
  if (conversations.length === 0) {
    return (
      <p
        className="text-muted-foreground px-2 py-2 text-sm leading-relaxed text-pretty"
        role="status"
      >
        {search ? t("empty_search", { search }) : t("empty")}
      </p>
    );
  }

  return (
    <div className="flex flex-col">
      <ul aria-busy={query.isFetching} className="flex flex-col">
        {conversations.map(conversation => (
          <li key={conversation.id}>
            <button
              className="hover:bg-muted focus-visible:ring-ring/50 flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-start text-sm outline-none focus-visible:ring-3"
              onClick={() => {
                onPick(conversation.id);
              }}
              type="button"
            >
              <ConversationAvatar
                conversation={conversation}
                people={people}
                size={32}
              />
              <span className="truncate font-medium">
                {nameOf(conversation, people)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <LoadMore query={query} />
    </div>
  );
};
