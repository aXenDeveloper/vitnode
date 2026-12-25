import { ArrowClockwiseIcon } from "@phosphor-icons/react/ssr";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useTranslations } from "use-intl";

import { inboxQueryOptions, peopleOf } from "@/client/queries";

import { ConversationAvatar } from "../inbox/conversation-avatar";
import { personName } from "./thread-context";

/** The viewer's open conversations matching `search`, to tick. */
export const ForwardTargets = ({
  excludedId,
  isFull,
  onToggle,
  search,
  selected,
  viewerId,
}: {
  excludedId: number;
  isFull: boolean;
  onToggle: (id: number) => void;
  search: string;
  selected: ReadonlySet<number>;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.thread");
  const query = useInfiniteQuery(
    inboxQueryOptions({ filter: "all", search, viewerId }),
  );

  if (query.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-3 px-2 py-1" role="status">
        <span className="sr-only">{t("forward.loading")}</span>
        {["a", "b", "c", "d"].map(key => (
          <Skeleton className="h-9" key={key} />
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-3 text-sm"
        role="alert"
      >
        {t("forward.load_error")}
        <Button
          isLoading={query.isFetching}
          onClick={() => void query.refetch()}
          size="sm"
          variant="outline"
        >
          <ArrowClockwiseIcon aria-hidden />
          {t("forward.retry")}
        </Button>
      </div>
    );
  }

  const people = peopleOf(query.data.pages);
  const conversations = query.data.pages
    .flatMap(page => page.conversations)
    .filter(
      item =>
        item.id !== excludedId &&
        item.kind !== "global" &&
        item.status === "open",
    );
  if (conversations.length === 0 && !query.hasNextPage) {
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-0.5 text-center text-sm"
        role="status"
      >
        <p className="font-medium">{t("forward.empty")}</p>
        <p className="text-muted-foreground">{t("forward.empty_desc")}</p>
      </div>
    );
  }

  return (
    <ul>
      {conversations.map(item => {
        const peer = item.peerId === null ? undefined : people[item.peerId];
        const isChecked = selected.has(item.id);

        return (
          <li key={item.id}>
            <label className="hover:bg-muted/50 has-disabled:text-muted-foreground flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-sm">
              <Checkbox
                checked={isChecked}
                disabled={!isChecked && isFull}
                onCheckedChange={() => {
                  onToggle(item.id);
                }}
              />
              <ConversationAvatar
                conversation={item}
                people={people}
                size={28}
              />
              <span className="truncate font-medium">
                {item.name ?? (peer ? personName(peer) : t("deleted_member"))}
              </span>
            </label>
          </li>
        );
      })}
      {query.hasNextPage && (
        <li className="p-2">
          <Button
            className="w-full"
            isLoading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
            size="sm"
            variant="ghost"
          >
            {t("forward.more")}
          </Button>
        </li>
      )}
    </ul>
  );
};
