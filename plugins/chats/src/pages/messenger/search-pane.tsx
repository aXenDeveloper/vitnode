import { XIcon } from "@phosphor-icons/react/ssr";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { DateFormat } from "@vitnode/core/components/date-format";
import { Button } from "@vitnode/core/components/ui/button";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import React from "react";
import { useTranslations } from "use-intl";

import { messageSearchQueryOptions, peopleOf } from "@/client/queries";
import {
  LoadMore,
  PartEmpty,
  PartError,
  PeopleSkeleton,
} from "@/ui/group/load-state";
import { useConversationLabels } from "@/ui/inbox/conversation-label";
import { SearchInput } from "@/ui/inbox/search-input";
import { useDelayed } from "@/ui/use-delayed";

const MIN_LENGTH = 2;

const Results = ({
  conversationId,
  onJump,
  search,
  viewerId,
}: {
  conversationId: number;
  onJump: (sequence: number) => void;
  search: string;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.pages.search");
  const { personName } = useConversationLabels();
  const query = useInfiniteQuery({
    ...messageSearchQueryOptions({ conversationId, q: search, viewerId }),
    enabled: search.length >= MIN_LENGTH,
    placeholderData: keepPreviousData,
  });

  if (search.length < MIN_LENGTH) {
    return (
      <p className="text-muted-foreground py-2 text-sm leading-relaxed">
        {t("hint")}
      </p>
    );
  }
  if (query.isPending) {
    return (
      <div aria-busy="true" role="status">
        <span className="sr-only">{t("loading")}</span>
        <PeopleSkeleton rows={3} />
      </div>
    );
  }
  if (query.isError) {
    return (
      <PartError
        isRetrying={query.isFetching}
        onRetry={() => void query.refetch()}
        text={t("error")}
      />
    );
  }
  const people = peopleOf(query.data.pages);
  const results = query.data.pages.flatMap(page => page.results);
  if (results.length === 0) {
    return (
      <div role="status">
        <PartEmpty
          description={t("empty_desc")}
          title={t("empty", { search })}
        />
      </div>
    );
  }

  return (
    <div aria-busy={query.isFetching} className="flex flex-col gap-2">
      <ul aria-label={t("results")} className="-mx-2 flex flex-col">
        {results.map(result => (
          <li key={result.messageId}>
            <button
              className="hover:bg-muted focus-visible:ring-ring/50 flex min-h-11 w-full cursor-pointer flex-col gap-1 rounded-md px-2 py-2 text-start outline-none focus-visible:ring-3"
              onClick={() => {
                onJump(result.sequence);
              }}
              type="button"
            >
              <span className="flex w-full items-baseline justify-between gap-2 text-xs">
                <span className="truncate font-medium">
                  {personName(result.senderId, people)}
                </span>
                <span className="text-muted-foreground shrink-0">
                  <DateFormat date={result.createdAt} />
                </span>
              </span>
              <span className="line-clamp-3 text-sm leading-relaxed wrap-anywhere">
                {result.snippet}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <LoadMore query={query} />
    </div>
  );
};

/** Finds messages in one conversation. Fills its parent, which gives it a height. */
export const SearchPane = ({
  conversationId,
  onClose,
  onJump,
  viewerId,
}: {
  conversationId: number;
  /** Renders a close button; leave out inside a drawer. */
  onClose?: () => void;
  onJump: (sequence: number) => void;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.pages.search");
  const [text, setText] = React.useState("");
  const search = useDelayed(text.trim());

  return (
    <search className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-14 shrink-0 items-center gap-1 border-b p-2">
        <SearchInput
          autoFocus
          label={t("label")}
          onChange={setText}
          placeholder={t("placeholder")}
          value={text}
        />
        {onClose ? (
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
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Results
          conversationId={conversationId}
          onJump={onJump}
          search={search}
          viewerId={viewerId}
        />
      </div>
    </search>
  );
};
