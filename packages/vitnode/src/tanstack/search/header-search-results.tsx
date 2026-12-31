import {
  ArrowRightIcon,
  HashIcon,
  MagnifyingGlassMinusIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { EmptyMessage } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchResultGroup } from "@/views/search/search-result-group";

import type {
  HeaderSearchEntry,
  SearchSourceGroup,
} from "./header-search-model";
import type { HeaderSearchResults } from "./use-header-search-results";

import {
  IconThumbnail,
  ItemRow,
  ItemThumbnail,
  SourceItemThumbnail,
} from "./header-search-rows";

type SearchSourceLabelTranslator = (key: string) => string;

const SKELETON_ROWS = ["a", "b", "c"];

/** What every group of options needs to draw and select its rows. */
interface OptionListProps {
  activeId: string | undefined;
  optionProps: (
    entry: HeaderSearchEntry,
  ) => React.HTMLAttributes<HTMLDivElement>;
  pattern: null | RegExp;
}

const ResultsSkeleton = () => (
  <div aria-hidden className="flex flex-col gap-1 p-1">
    {SKELETON_ROWS.map(id => (
      <div className="flex items-center gap-3 p-1" key={id}>
        <Skeleton className="size-10 shrink-0 rounded-md" />
        <Skeleton className="h-4 w-full rounded-sm" />
      </div>
    ))}
  </div>
);

/** Nothing to show: loading failed, nothing matches or nothing is popular. */
const NoResults = ({
  hasFailed,
  isSuggesting,
}: Pick<HeaderSearchResults, "hasFailed" | "isSuggesting">) => {
  const t = useTranslations("core.search");
  if (hasFailed) {
    return (
      <p
        role="alert"
        className="text-muted-foreground px-3 py-6 text-center text-sm leading-relaxed text-pretty"
      >
        {t("dialog.error")}
      </p>
    );
  }

  return (
    <EmptyMessage
      illustration="search"
      role="status"
      icon={<MagnifyingGlassMinusIcon aria-hidden weight="duotone" />}
    >
      {isSuggesting ? t("dialog.no_results") : t("dialog.popular_empty")}
    </EmptyMessage>
  );
};

const SourceGroup = ({
  activeId,
  group,
  optionProps,
  pattern,
}: OptionListProps & { group: SearchSourceGroup }) => {
  const tSource = useTranslations() as unknown as SearchSourceLabelTranslator;

  return (
    <SearchResultGroup label={tSource(group.source.labelKey)}>
      {group.entries.map(entry => (
        <ItemRow
          active={activeId === entry.id}
          context={entry.item.context}
          excerpt={entry.item.excerpt}
          key={entry.id}
          optionProps={optionProps(entry)}
          pattern={pattern}
          thumbnail={
            <SourceItemThumbnail
              fallback={group.source.icon}
              item={entry.item}
            />
          }
          title={entry.item.title}
        />
      ))}
    </SearchResultGroup>
  );
};

/** Every option, in the order of `results.entries`. */
const ResultOptions = ({
  results,
  term,
  ...options
}: OptionListProps & { results: HeaderSearchResults; term: string }) => {
  const t = useTranslations("core.search");
  const tTags = useTranslations("core.tags");
  const { activeId, optionProps, pattern } = options;
  const { entries, hasItems, isSuggesting, leadingGroups, tagEntries } =
    results;

  return (
    <>
      {leadingGroups.map(group => (
        <SourceGroup {...options} group={group} key={group.source.id} />
      ))}
      {hasItems && (
        <SearchResultGroup
          label={isSuggesting ? t("dialog.suggestions") : t("dialog.popular")}
        >
          {entries.map(
            entry =>
              entry.kind === "item" && (
                <ItemRow
                  active={activeId === entry.id}
                  context={entry.item.context}
                  date={entry.item.createdAt}
                  excerpt={entry.item.excerpt}
                  key={entry.id}
                  optionProps={optionProps(entry)}
                  pattern={pattern}
                  thumbnail={<ItemThumbnail item={entry.item} />}
                  title={entry.item.title}
                />
              ),
          )}
        </SearchResultGroup>
      )}
      {tagEntries.length > 0 && (
        <SearchResultGroup label={tTags("search_group")}>
          {tagEntries.map(entry => (
            <ItemRow
              active={activeId === entry.id}
              context={tTags("search_tag_hint")}
              key={entry.id}
              optionProps={optionProps(entry)}
              pattern={pattern}
              thumbnail={<IconThumbnail icon={HashIcon} />}
              title={entry.tag.label}
            />
          ))}
        </SearchResultGroup>
      )}
      {results.trailingGroups.map(group => (
        <SourceGroup {...options} group={group} key={group.source.id} />
      ))}
      {entries.map(
        entry =>
          entry.kind === "see-all" && (
            <div
              className={cn(
                "text-primary flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium wrap-anywhere pointer-coarse:min-h-11",
                activeId === entry.id && "bg-accent",
              )}
              key={entry.id}
              {...optionProps(entry)}
            >
              <ArrowRightIcon aria-hidden className="size-4 shrink-0" />
              {t("dialog.see_all", { term })}
            </div>
          ),
      )}
    </>
  );
};

/** The scrolling panel under the field: a skeleton, a message or the options. */
export const HeaderSearchResultsPanel = ({
  activeId,
  listId,
  optionProps,
  results,
  term,
}: Omit<OptionListProps, "pattern"> & {
  /** The listbox's id, which the field controls. */
  listId: string;
  results: HeaderSearchResults;
  /** The trimmed text in the field. */
  term: string;
}) => {
  const t = useTranslations("core.search");
  const { isLoading, resultCount } = results;

  return (
    <div className="max-h-[min(28rem,60dvh,calc(88dvh-8rem))] overflow-y-auto overscroll-contain border-t p-2">
      {isLoading ? (
        <ResultsSkeleton />
      ) : (
        resultCount === 0 && (
          <NoResults
            hasFailed={results.hasFailed}
            isSuggesting={results.isSuggesting}
          />
        )
      )}
      <div
        aria-label={t("dialog.label")}
        className="flex flex-col gap-2"
        id={listId}
        role="listbox"
      >
        {!isLoading && (
          <ResultOptions
            activeId={activeId}
            optionProps={optionProps}
            pattern={results.pattern}
            results={results}
            term={term}
          />
        )}
      </div>
    </div>
  );
};
