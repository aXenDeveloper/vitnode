import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Avatar } from "@vitnode/core/components/avatar";
import { useTranslations } from "use-intl";

import { contactsQueryOptions } from "@/client/queries";
import { displayName } from "@/ui/inbox/conversation-label";

import { PartError, PeopleSkeleton } from "./group/load-state";

/** Members the viewer may write to, as buttons. Needs the `inbox` and `group` messages. */
export const ContactList = ({
  onPick,
  search,
  viewerId,
}: {
  onPick: (person: ContentPublicPerson) => void;
  search: string;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.inbox.compose");
  const query = useQuery({
    ...contactsQueryOptions({ purpose: "direct", search, viewerId }),
    placeholderData: keepPreviousData,
  });

  if (query.isPending) {
    return (
      <div aria-busy="true" className="px-2">
        <PeopleSkeleton />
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
  if (query.data.people.length === 0) {
    return (
      <p
        className="text-muted-foreground px-2 py-3 text-sm leading-relaxed text-pretty"
        role="status"
      >
        {search ? t("empty_search", { search }) : t("empty")}
      </p>
    );
  }

  return (
    <ul
      aria-busy={query.isFetching}
      aria-label={t("results")}
      className="flex flex-col"
    >
      {query.data.people.map(person => (
        <li key={person.id}>
          <button
            className="hover:bg-muted focus-visible:ring-ring/50 flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-start text-sm outline-none focus-visible:ring-3"
            onClick={() => {
              onPick(person);
            }}
            type="button"
          >
            <Avatar alt="" size={32} user={person} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">
                {displayName(person)}
              </span>
              <span className="text-muted-foreground truncate text-xs">
                @{person.nameCode}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
};
