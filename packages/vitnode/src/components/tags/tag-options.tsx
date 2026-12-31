import type { ContentTagChoice } from "@vitnode/api/content";

import {
  HashIcon,
  LockSimpleIcon,
  PlusCircleIcon,
  StarIcon,
  TagIcon,
} from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { OptionsError } from "@/components/options-error";
import {
  ComboboxEmpty,
  ComboboxItem,
  ComboboxLeavingItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Skeleton } from "@/components/ui/skeleton";

import {
  isSuggestOption,
  type PickerOption,
  type TagRows,
  type TagSearch,
} from "./use-tag-picker";

const TagRow = ({ tag }: { tag: PickerOption }) => {
  const t = useTranslations("core.tags");

  if (isSuggestOption(tag)) {
    return (
      <>
        <PlusCircleIcon
          aria-hidden="true"
          className="text-muted-foreground"
          weight="duotone"
        />
        <span className="min-w-0 truncate">
          {t("suggest", { label: tag.label })}
        </span>
      </>
    );
  }

  return (
    <>
      <HashIcon
        aria-hidden="true"
        className="text-muted-foreground"
        weight="duotone"
      />
      <span className="min-w-0 truncate">{tag.label}</span>
      {tag.recommended || tag.restricted ? (
        <span className="text-muted-foreground ms-auto flex shrink-0 items-center gap-1 ps-2">
          {tag.recommended ? (
            <StarIcon
              aria-label={t("recommended_label")}
              role="img"
              weight="duotone"
            />
          ) : null}
          {tag.restricted ? (
            <LockSimpleIcon
              aria-label={t("restricted_label")}
              role="img"
              weight="duotone"
            />
          ) : null}
        </span>
      ) : null}
    </>
  );
};

/**
 * Explains the row icons; each icon already carries its own label for screen
 * readers.
 */
const TagLegend = ({ tags }: { tags: readonly ContentTagChoice[] }) => {
  const t = useTranslations("core.tags");
  const showsRecommended = tags.some(tag => tag.recommended);
  const showsRestricted = tags.some(tag => tag.restricted);
  if (!showsRecommended && !showsRestricted) return null;

  return (
    <div
      aria-hidden="true"
      className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-3 py-2 text-xs leading-relaxed"
    >
      {showsRecommended ? (
        <span className="flex items-center gap-1.5">
          <StarIcon className="shrink-0" weight="duotone" />
          {t("recommended_label")}
        </span>
      ) : null}
      {showsRestricted ? (
        <span className="flex items-center gap-1.5">
          <LockSimpleIcon className="shrink-0" weight="duotone" />
          {t("restricted_label")}
        </span>
      ) : null}
    </div>
  );
};

/** The tag picker's popup: the list, or why there is none yet. */
export const TagOptions = ({
  emptyMessage,
  picker,
  search,
}: {
  emptyMessage: string;
  picker: TagRows;
  search: TagSearch;
}) => {
  if (search.isPending) {
    return (
      <div className="flex flex-col gap-2 p-2">
        <Skeleton className="h-6 rounded-sm" />
        <Skeleton className="h-6 rounded-sm" />
      </div>
    );
  }
  if (search.hasFailed) return <OptionsError onRetry={search.retry} />;

  return (
    <>
      <ComboboxEmpty>
        <span className="flex items-center gap-2">
          <TagIcon aria-hidden="true" weight="duotone" />
          {emptyMessage}
        </span>
      </ComboboxEmpty>
      <ComboboxList aria-busy={search.isFetching}>
        {picker.rows.map(tag =>
          picker.shownIds.has(tag.id) ? (
            <ComboboxItem
              entering={picker.enteringIds.has(tag.id)}
              key={tag.id}
              onEntered={() => {
                picker.onEntered(tag.id);
              }}
              value={tag}
            >
              <TagRow tag={tag} />
            </ComboboxItem>
          ) : (
            <ComboboxLeavingItem
              key={`leaving-${tag.id}`}
              onLeft={() => {
                picker.onLeft(tag.id);
              }}
            >
              <TagRow tag={tag} />
            </ComboboxLeavingItem>
          ),
        )}
      </ComboboxList>
      <TagLegend tags={picker.listed} />
    </>
  );
};
