import type { ContentTagChoice } from "@vitnode/api/content";

import { ClockIcon } from "@phosphor-icons/react/ssr";
import { contentTagKey } from "@vitnode/api/content/tags/normalize";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import {
  Combobox,
  ComboboxChip,
  ComboboxChipList,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { SlidingNumber } from "@/components/ui/sliding-number";

import { splitPastedTagLabels } from "./tag-href";
import { TagOptions } from "./tag-options";
import { fetchContentTagPicker, suggestContentTag } from "./tags-query";
import { useTagNotices } from "./use-tag-notices";
import {
  isSuggestOption,
  type PickerOption,
  suggestOptionFor,
  useTagRows,
  useTagSearch,
} from "./use-tag-picker";

const isSameTag = (item: PickerOption, value: PickerOption) =>
  item.id === value.id;

/** The existing tag each pasted label names, leaving out labels without one. */
const findPastedTags = async (
  labels: string[],
  exclude: readonly number[],
): Promise<ContentTagChoice[]> => {
  const found = await Promise.all(
    labels.map(async label => {
      const { tags } = await fetchContentTagPicker({ exclude, search: label });
      const key = contentTagKey(label);

      return tags.find(tag => contentTagKey(tag.label) === key) ?? null;
    }),
  );

  return found.filter(tag => tag !== null);
};

const PendingTagIcon = () => {
  const t = useTranslations("core.tags");

  return (
    <>
      <ClockIcon
        aria-hidden="true"
        className="text-muted-foreground size-3.5 shrink-0"
        weight="duotone"
      />
      <span className="sr-only">{t("pending_label")}</span>
    </>
  );
};

export interface ContentTagInputProps {
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  disabled?: boolean;
  id?: string;
  /**
   * Most tags the record may carry: the counter and the limit. Load it with
   * `contentTagLimitQueryOptions`. A record over it keeps its tags, and takes
   * another one once it is below.
   */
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
 * <ContentTagInput max={max} onChange={setTags} value={tags} />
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
  const notices = useTagNotices();
  const anchor = useComboboxAnchor();
  const [notice, setNotice] = React.useState("");
  const [suggesting, setSuggesting] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const search = useTagSearch({ disabled });
  const full = value.length >= max;
  const limitMessage = t(
    value.length > max ? "limit_exceeded" : "limit_reached",
    { max },
  );
  // A suggestion or a pasted list lands later, on the tags chosen by then.
  const valueRef = React.useRef(value);
  React.useLayoutEffect(() => {
    valueRef.current = value;
  }, [value]);
  const chosenIds = new Set(value.map(tag => tag.id));
  const offersSuggestion = search.canSuggestTyped && !full && !suggesting;
  const picker = useTagRows({
    chosenIds,
    full,
    suggestOption: offersSuggestion
      ? suggestOptionFor(search.typed, [...search.tags, ...value])
      : null,
    tags: search.tags,
  });

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (next) picker.release();
    else picker.freeze();
  };

  const add = (tags: readonly ContentTagChoice[]) => {
    const current = valueRef.current;
    const next = [...current];
    for (const tag of tags) {
      if (next.length >= max) break;
      if (!next.some(entry => entry.id === tag.id)) next.push(tag);
    }
    onChange(next);
    if (open && next.length >= max) changeOpen(false);

    return next.length - current.length;
  };

  const suggest = async (label: string) => {
    setSuggesting(true);
    setNotice(t("suggest_sending", { label }));
    const result = await suggestContentTag(label);
    setSuggesting(false);
    if (!result.ok) {
      setNotice(notices.suggestFailed(result));

      return;
    }
    const added = add([result.tag]);
    search.clearInput();
    search.clearSearch();
    setNotice(
      added === 0 ? t("limit_reached", { max }) : notices.suggested(result.tag),
    );
  };

  const onPaste = async (event: React.ClipboardEvent<HTMLInputElement>) => {
    const labels = splitPastedTagLabels(event.clipboardData.getData("text"));
    if (labels.length < 2) return;
    event.preventDefault();

    let matches: ContentTagChoice[];
    try {
      matches = await findPastedTags(labels, [...chosenIds]);
    } catch {
      setNotice(t("paste_error"));

      return;
    }
    const added = add(matches);
    search.clearInput();
    setNotice(notices.pasted({ added, skipped: labels.length - added }));
  };

  const onPick = (next: PickerOption[]) => {
    const suggested = next.find(isSuggestOption);
    if (suggested) {
      void suggest(suggested.label);

      return;
    }
    const picked = next.slice(0, max);
    onChange(picked);
    picker.move(new Set(picked.map(tag => tag.id)));
    if (open && picked.length >= max) changeOpen(false);
    search.reset();
    setNotice("");
  };

  const emptyMessage = search.isEmpty ? t("empty_vocabulary") : t("no_match");
  const placeholder = search.canSuggest
    ? t("placeholder_suggest")
    : search.isEmpty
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
        inputValue={search.inputValue}
        isItemEqualToValue={isSameTag}
        items={picker.items}
        itemToStringLabel={(item: PickerOption) => item.label}
        multiple
        onInputValueChange={search.changeInput}
        onOpenChange={next => {
          // Nothing left to pick at the limit, and the field says so itself.
          if (next && full) return;
          changeOpen(next);
        }}
        onOpenChangeComplete={next => {
          if (!next) picker.release();
        }}
        onValueChange={onPick}
        open={open}
        value={[...value]}
      >
        <ComboboxChips ref={anchor} showTrigger={!full && !search.isEmpty}>
          <ComboboxChipList>
            {value.map(tag => (
              <ComboboxChip
                className={cn(
                  tag.pending &&
                    "bg-background outline-border outline-1 outline-dashed",
                )}
                icon={tag.pending ? <PendingTagIcon /> : undefined}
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
            placeholder={
              full ? limitMessage : value.length === 0 ? placeholder : undefined
            }
            readOnly={full}
          />
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          <TagOptions
            emptyMessage={full ? limitMessage : emptyMessage}
            picker={picker}
            search={search}
          />
        </ComboboxContent>
      </Combobox>
    </div>
  );
};
