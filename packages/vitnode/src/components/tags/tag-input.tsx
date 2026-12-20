import type { ContentTagChoice } from "@vitnode/api/content";

import {
  ClockIcon,
  HashIcon,
  LockSimpleIcon,
  PlusCircleIcon,
  StarIcon,
  TagIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { contentTagKey } from "@vitnode/api/content/tags/normalize";
import { cn } from "cn";
import React from "react";
import { useDebouncedCallback } from "use-debounce";
import { useTranslations } from "use-intl";

import {
  Combobox,
  ComboboxChip,
  ComboboxChipList,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";

import { splitPastedTagLabels } from "./tag-href";
import {
  contentTagPickerQueryOptions,
  fetchContentTagPicker,
  suggestContentTag,
} from "./tags-query";

/** The "Suggest …" row: not a tag yet, so it has no id. */
interface SuggestOption extends ContentTagChoice {
  suggest: true;
}

type PickerOption = ContentTagChoice | SuggestOption;

const SUGGEST_ID = -1;

const isSuggestOption = (item: PickerOption): item is SuggestOption =>
  "suggest" in item;

const isSameTag = (item: PickerOption, value: PickerOption) =>
  item.id === value.id;

export interface ContentTagInputProps {
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  disabled?: boolean;
  id?: string;
  /** Most tags the record may carry: the counter and the limit. */
  max: number;
  onChange: (tags: ContentTagChoice[]) => void;
  /** The chosen tags, in order. */
  value: readonly ContentTagChoice[];
}

/**
 * Picks a record's tags from the shared vocabulary: an accessible token
 * combobox with keyboard navigation (arrows, Enter, Backspace removes the
 * last tag), removable chips, a `chosen/max` counter, and paste of a
 * comma-separated list matched against existing tags. Offers the active tags
 * the member's roles may add, recommended ones first. When their roles may
 * suggest tags, a label with no match offers "Suggest …": the new tag is added
 * at once, marked as waiting for staff approval. Needs the `core.tags` route
 * messages and a signed-in member (the picker API is members only).
 *
 * @example
 * ```tsx
 * <ContentTagInput max={5} onChange={setTags} value={tags} />
 * ```
 */
export const ContentTagInput = ({
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  disabled,
  id,
  max,
  onChange,
  value,
}: ContentTagInputProps) => {
  const t = useTranslations("core.tags");
  const anchor = useComboboxAnchor();
  const [search, setSearch] = React.useState("");
  const [inputValue, setInputValue] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [suggesting, setSuggesting] = React.useState(false);
  const full = value.length >= max;
  const exclude = value.map(tag => tag.id);
  const { data, isPending } = useQuery({
    ...contentTagPickerQueryOptions({ exclude, search }),
    enabled: !disabled,
  });
  const updateSearch = useDebouncedCallback((next: string) => {
    setSearch(next.trim());
  }, 200);

  const typed = inputValue.trim();
  const typedKey = contentTagKey(typed);
  const canSuggest = data?.canSuggest === true;
  // Offered once the list answers for what is typed, so the row never
  // flickers in before an exact match arrives.
  const suggestOption: null | SuggestOption =
    canSuggest &&
    !full &&
    !suggesting &&
    typed !== "" &&
    search === typed &&
    !isPending &&
    ![...(data?.tags ?? []), ...value].some(
      tag => contentTagKey(tag.label) === typedKey,
    )
      ? { id: SUGGEST_ID, label: typed, slug: "", suggest: true }
      : null;
  const items: PickerOption[] = full
    ? []
    : [...(data?.tags ?? []), ...(suggestOption ? [suggestOption] : [])];

  const add = (tags: readonly ContentTagChoice[]) => {
    const next = [...value];
    for (const tag of tags) {
      if (next.length >= max) break;
      if (!next.some(entry => entry.id === tag.id)) next.push(tag);
    }
    onChange(next);

    return next.length - value.length;
  };

  const suggest = async (label: string) => {
    setSuggesting(true);
    setNotice(t("suggest_sending", { label }));
    const result = await suggestContentTag(label);
    setSuggesting(false);
    if (!result.ok) {
      setNotice(
        result.error === "filtered"
          ? t("suggest_error.filtered", {
              words: (result.words ?? []).join(", "),
            })
          : t(`suggest_error.${result.error}`),
      );

      return;
    }
    const added = add([result.tag]);
    setInputValue("");
    setSearch("");
    setNotice(
      added === 0
        ? t("limit_reached", { max })
        : result.tag.pending
          ? t("suggest_pending", { label: result.tag.label })
          : t("suggest_existing", { label: result.tag.label }),
    );
  };

  const onPaste = async (event: React.ClipboardEvent<HTMLInputElement>) => {
    const labels = splitPastedTagLabels(event.clipboardData.getData("text"));
    if (labels.length < 2) return;
    event.preventDefault();

    const found = await Promise.all(
      labels.map(async label => {
        const { tags } = await fetchContentTagPicker({
          exclude,
          search: label,
        });
        const key = contentTagKey(label);

        return tags.find(tag => contentTagKey(tag.label) === key) ?? null;
      }),
    );
    const matches = found.filter(tag => tag !== null);
    const added = add(matches);
    const skipped = labels.length - added;
    setInputValue("");
    setNotice(
      skipped > 0
        ? t("paste_partial", { added, skipped })
        : t("paste_added", { added }),
    );
  };

  const showsRecommended = items.some(tag => tag.recommended);
  const showsRestricted = items.some(tag => tag.restricted);
  const empty = data?.empty === true;
  const placeholder = full
    ? t("limit_reached", { max })
    : canSuggest
      ? t("placeholder_suggest")
      : empty
        ? t("empty_vocabulary")
        : t("placeholder");

  return (
    // Enter picks the highlighted tag (the combobox handles it first); it
    // never submits the surrounding form from here.
    <div
      className="flex flex-col gap-1.5"
      onKeyDown={event => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
        }
      }}
    >
      <div className="text-muted-foreground flex items-start justify-between gap-3 text-xs leading-relaxed">
        <p aria-live="polite" className="min-h-lh min-w-0">
          {notice}
        </p>
        <span
          aria-label={t("count_label", { count: value.length, max })}
          className={cn(
            "flex shrink-0 tabular-nums",
            full && "text-foreground font-medium",
          )}
        >
          <SlidingNumber value={value.length} />/{max}
        </span>
      </div>
      <Combobox
        autoHighlight
        disabled={disabled}
        filter={null}
        inputValue={inputValue}
        isItemEqualToValue={isSameTag}
        items={items}
        itemToStringLabel={(item: PickerOption) => item.label}
        multiple
        onInputValueChange={next => {
          setInputValue(next);
          updateSearch(next);
        }}
        onValueChange={(next: PickerOption[]) => {
          const picked = next.find(isSuggestOption);
          if (picked) {
            void suggest(picked.label);

            return;
          }
          onChange(next.slice(0, max));
          setInputValue("");
          setNotice("");
        }}
        value={[...value]}
      >
        <ComboboxChips ref={anchor} showTrigger={!full && !empty}>
          <ComboboxChipList>
            {value.map(tag => (
              <ComboboxChip
                className={cn(
                  tag.pending &&
                    "bg-background outline-border outline-1 outline-dashed",
                )}
                icon={
                  tag.pending ? (
                    <>
                      <ClockIcon
                        aria-hidden="true"
                        className="text-muted-foreground size-3.5 shrink-0"
                        weight="duotone"
                      />
                      <span className="sr-only">{t("pending_label")}</span>
                    </>
                  ) : undefined
                }
                key={tag.id}
              >
                {tag.label}
              </ComboboxChip>
            ))}
          </ComboboxChipList>
          <ComboboxChipsInput
            aria-describedby={describedBy}
            aria-invalid={invalid}
            disabled={disabled}
            id={id}
            onPaste={event => {
              void onPaste(event);
            }}
            placeholder={value.length === 0 || full ? placeholder : undefined}
            readOnly={full}
          />
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          {isPending ? (
            <div className="flex flex-col gap-2 p-2">
              <Skeleton className="h-6 rounded-sm" />
              <Skeleton className="h-6 rounded-sm" />
            </div>
          ) : (
            <>
              <ComboboxEmpty>
                <span className="flex items-center gap-2">
                  <TagIcon aria-hidden="true" weight="duotone" />
                  {full
                    ? t("limit_reached", { max })
                    : empty
                      ? t("empty_vocabulary")
                      : t("no_match")}
                </span>
              </ComboboxEmpty>
              <ComboboxList>
                {(tag: PickerOption) =>
                  isSuggestOption(tag) ? (
                    <ComboboxItem key="suggest" value={tag}>
                      <PlusCircleIcon
                        aria-hidden="true"
                        className="text-muted-foreground"
                        weight="duotone"
                      />
                      <span className="min-w-0 truncate">
                        {t("suggest", { label: tag.label })}
                      </span>
                    </ComboboxItem>
                  ) : (
                    <ComboboxItem key={tag.id} value={tag}>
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
                    </ComboboxItem>
                  )
                }
              </ComboboxList>
              {/* Explains the row icons; each icon already carries its own
                  label for screen readers. */}
              {showsRecommended || showsRestricted ? (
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
              ) : null}
            </>
          )}
        </ComboboxContent>
      </Combobox>
    </div>
  );
};
