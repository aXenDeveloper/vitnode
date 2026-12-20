import type { ContentTagSummary } from "@vitnode/api/content";

import {
  HashIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  TrashIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { CONTENT_TAG_LIMITS } from "@vitnode/api/content/tags/normalize";
import React from "react";
import { useDebounce } from "use-debounce";
import { useLocale, useTranslations } from "use-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";

import { searchTagFacetsQueryOptions } from "./search-filters-query";
import { SEARCH_TERM_DEBOUNCE_MS } from "./search-params";

const chipClassName =
  "bg-muted text-foreground flex h-7 max-w-full min-w-0 items-center gap-1 rounded-full ps-2.5 pe-0.5 text-sm";
const removeClassName =
  "hover:bg-background focus-visible:ring-ring relative flex size-6 shrink-0 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 [&_svg_path[opacity]]:hidden";

/** The label of a selected slug: resolved by the API, else the slug itself. */
const searchTagLabel = (
  slug: string,
  resolved: readonly ContentTagSummary[] | undefined,
): string => resolved?.find(tag => tag.slug === slug)?.label ?? slug;

const SearchTagChip = ({
  label,
  onRemove,
}: {
  label: string;
  onRemove: () => void;
}) => {
  const t = useTranslations("core.tags");

  return (
    <span className={chipClassName}>
      <HashIcon
        aria-hidden="true"
        className="text-muted-foreground size-3.5 shrink-0"
        weight="duotone"
      />
      <span className="min-w-0 truncate">{label}</span>
      <button
        aria-label={t("filter_remove", { label })}
        className={removeClassName}
        onClick={onRemove}
        type="button"
      >
        <XIcon aria-hidden className="size-3.5" />
      </button>
    </span>
  );
};

const TagOptions = ({
  onPick,
  selected,
  term,
}: {
  onPick: (tag: ContentTagSummary) => void;
  selected: readonly string[];
  term: string;
}) => {
  const t = useTranslations("core.tags");
  const locale = useLocale();
  const [debounced] = useDebounce(term.trim(), SEARCH_TERM_DEBOUNCE_MS / 2);
  const { data, isError, isPending } = useQuery(
    searchTagFacetsQueryOptions({ locale, tags: selected, term: debounced }),
  );

  if (isPending) {
    return (
      <div className="flex flex-col gap-1 p-1">
        <Skeleton className="h-8 rounded-md" />
        <Skeleton className="h-8 rounded-md" />
        <Skeleton className="h-8 rounded-md" />
      </div>
    );
  }
  if (isError) {
    return (
      <p
        className="text-destructive px-2 py-3 text-sm leading-relaxed"
        role="alert"
      >
        {t("filter_load_error")}
      </p>
    );
  }
  if (!data.tags.length) {
    return (
      <p className="text-muted-foreground px-2 py-3 text-sm leading-relaxed">
        {t("filter_none")}
      </p>
    );
  }

  return data.tags.map(tag => (
    <button
      className="hover:bg-muted focus-visible:bg-muted flex min-h-9 items-center gap-2 rounded-md px-2 text-start text-sm focus-visible:outline-none"
      key={tag.id}
      onClick={() => onPick(tag)}
      type="button"
    >
      <HashIcon
        aria-hidden="true"
        className="text-muted-foreground size-4 shrink-0"
        weight="duotone"
      />
      <span className="min-w-0 flex-1 truncate">{tag.label}</span>
      <span className="text-muted-foreground text-xs tabular-nums">
        {tag.count}
      </span>
    </button>
  ));
};

/**
 * The search sidebar's tag filter: the selected tags as removable chips and an
 * "Add tag" picker offering the tags used beside them on readable results,
 * with counts. Selecting one ANDs it with the rest.
 */
export const SearchTagGroup = ({
  onChange,
  resolved,
  value,
}: {
  onChange: (slugs: string[]) => void;
  resolved?: readonly ContentTagSummary[];
  value: readonly string[];
}) => {
  const t = useTranslations("core.tags");
  const tFilters = useTranslations("core.search.filters");
  const [open, setOpen] = React.useState(false);
  const [term, setTerm] = React.useState("");
  const full = value.length >= CONTENT_TAG_LIMITS.maxSearchTags;

  return (
    <fieldset className="flex min-w-0 flex-col gap-1">
      <div className="flex items-center justify-between gap-2 px-2 pb-1">
        <legend className="text-foreground text-sm font-semibold">
          {t("filter_label")}
        </legend>
        {value.length > 0 && (
          <button
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded text-xs font-medium focus-visible:ring-2 focus-visible:outline-none"
            onClick={() => onChange([])}
            type="button"
          >
            {tFilters("reset")}
          </button>
        )}
      </div>
      <div className="px-2">
        <div className="bg-card border-input flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border p-1.5 shadow-xs">
          {value.map(slug => (
            <SearchTagChip
              key={slug}
              label={searchTagLabel(slug, resolved)}
              onRemove={() => onChange(value.filter(entry => entry !== slug))}
            />
          ))}
          {!full && (
            <Popover
              onOpenChange={next => {
                setOpen(next);
                if (!next) setTerm("");
              }}
              open={open}
            >
              <PopoverTrigger
                render={
                  <button
                    className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring flex h-7 items-center gap-1 rounded-full px-2 text-sm focus-visible:ring-2 focus-visible:outline-none [&_svg_path[opacity]]:hidden"
                    type="button"
                  />
                }
              >
                <PlusIcon aria-hidden className="size-4" />
                {t("filter_add")}
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="flex w-72 flex-col gap-0 p-0"
              >
                <label className="relative flex items-center border-b">
                  <span className="sr-only">{t("filter_search")}</span>
                  <MagnifyingGlassIcon
                    aria-hidden
                    className="text-muted-foreground pointer-events-none absolute start-3 size-4"
                    weight="duotone"
                  />
                  <input
                    autoComplete="off"
                    className="h-11 w-full bg-transparent ps-9 pe-3 text-base outline-none"
                    data-1p-ignore
                    onChange={event => setTerm(event.target.value)}
                    placeholder={t("filter_search")}
                    spellCheck={false}
                    type="search"
                    value={term}
                  />
                </label>
                <div className="flex max-h-72 flex-col gap-0.5 overflow-y-auto p-1">
                  {open && (
                    <TagOptions
                      onPick={tag => {
                        setOpen(false);
                        setTerm("");
                        if (!value.includes(tag.slug)) {
                          onChange([...value, tag.slug]);
                        }
                      }}
                      selected={value}
                      term={term}
                    />
                  )}
                </div>
              </PopoverContent>
            </Popover>
          )}
        </div>
      </div>
    </fieldset>
  );
};

/**
 * Above the results: the selected tags as chips, each removable, and "Clear
 * all" for every filter. Nothing without a selected tag.
 */
export const SearchActiveTags = ({
  onClearAll,
  onRemove,
  resolved,
  value,
}: {
  onClearAll: () => void;
  onRemove: (slug: string) => void;
  resolved?: readonly ContentTagSummary[];
  value: readonly string[];
}) => {
  const t = useTranslations("core.tags");
  if (value.length === 0) return null;

  return (
    <div
      aria-label={t("filter_label")}
      className="flex flex-wrap items-center gap-1.5"
      role="group"
    >
      {value.map(slug => (
        <SearchTagChip
          key={slug}
          label={searchTagLabel(slug, resolved)}
          onRemove={() => onRemove(slug)}
        />
      ))}
      <Button onClick={onClearAll} size="sm" variant="ghost">
        <TrashIcon aria-hidden="true" weight="duotone" />
        {t("filter_clear")}
      </Button>
    </div>
  );
};

/**
 * A shared link names tags that no longer work (archived, deleted, mistyped):
 * the search answered nothing rather than a broader question. Offers to drop
 * them.
 */
export const SearchMissingTags = ({
  missing,
  onRemove,
}: {
  missing: readonly string[];
  onRemove: () => void;
}) => {
  const t = useTranslations("core.tags");
  if (missing.length === 0) return null;

  return (
    <Alert role="alert" variant="warning">
      <WarningIcon aria-hidden="true" weight="duotone" />
      <AlertTitle>{t("missing_title")}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <span>
          {t("missing_desc", {
            count: missing.length,
            tags: missing.map(slug => `#${slug}`).join(", "),
          })}
        </span>
        <Button onClick={onRemove} size="sm" variant="outline">
          <XIcon aria-hidden="true" />
          {t("missing_remove")}
        </Button>
      </AlertDescription>
    </Alert>
  );
};
