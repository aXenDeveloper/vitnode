import { CheckIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { useDebounce } from "use-debounce";
import { useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { Skeleton } from "@/components/ui/skeleton";

import type { SearchResultAuthor } from "./types";

import { searchAuthorsQueryOptions } from "./search-filters-query";
import { SEARCH_TERM_DEBOUNCE_MS } from "./search-params";

/** The members the author picker offers for the typed `term`. */
export const AuthorOptions = ({
  onToggle,
  selected,
  term,
}: {
  onToggle: (author: SearchResultAuthor) => void;
  selected: SearchResultAuthor[];
  term: string;
}) => {
  const t = useTranslations("core.search");
  const [debounced] = useDebounce(term.trim(), SEARCH_TERM_DEBOUNCE_MS / 2);
  const { data, isError, isPending } = useQuery(
    searchAuthorsQueryOptions({ term: debounced }),
  );
  const authors = data?.authors ?? [];

  if (isPending || term.trim() !== debounced) {
    return (
      <div className="flex flex-col gap-1 p-1" role="status">
        <span className="sr-only">{t("filters.loadingAuthors")}</span>
        <Skeleton className="h-8 rounded-md" />
        <Skeleton className="h-8 rounded-md" />
        <Skeleton className="h-8 rounded-md" />
      </div>
    );
  }

  if (isError && !data) {
    return (
      <p
        className="text-destructive px-2 py-3 text-sm leading-relaxed"
        role="alert"
      >
        {t("dialog.error")}
      </p>
    );
  }

  if (authors.length === 0) {
    return (
      <p
        className="text-muted-foreground px-2 py-3 text-center text-sm wrap-anywhere"
        role="status"
      >
        {t("filters.noAuthors", { term })}
      </p>
    );
  }

  return (
    <>
      {authors.map(author => {
        const pressed = selected.some(entry => entry.id === author.id);

        return (
          <button
            aria-pressed={pressed}
            className="hover:bg-muted focus-visible:bg-muted focus-visible:ring-ring flex min-h-9 items-center gap-2.5 rounded-md px-2 py-1 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset pointer-coarse:min-h-11"
            key={author.id}
            onClick={() => onToggle(author)}
            type="button"
          >
            <Avatar alt="" size={24} user={author} />
            <span className="min-w-0 flex-1 truncate">{author.name}</span>
            <CheckIcon
              aria-hidden
              className={cn("text-primary size-4", !pressed && "invisible")}
            />
          </button>
        );
      })}
    </>
  );
};
