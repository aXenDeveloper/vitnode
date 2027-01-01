import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";

import { AutoFormLabel } from "@vitnode/core/components/form/common/label";
import { FormMessage, useFormField } from "@vitnode/core/components/ui/form";
import { useEffect } from "react";
import { useTranslations } from "use-intl";

import type { PrefixLabel, PrefixOptions } from "@/content/prefix";

import { prefixChoicesOf } from "./prefix-queries";
import { useDraft } from "./topic-composer";
import { useFoldForum } from "./topic-composer-ui";
import { PrefixSelect } from "./topic-prefix";

/**
 * For the field's `hidden`: this member has no prefix to choose in the forum.
 * One picked for another forum keeps the field mounted until
 * {@link TopicPrefixChoice} clears it.
 */
export const hasNoPrefixChoice = (
  value: null | number | undefined,
  options: PrefixOptions | undefined,
  forumId: number,
): boolean => !value && prefixChoicesOf(options, forumId).usable.length === 0;

/** The prefix in the composer and the editor. */
export const TopicPrefixChoice = ({
  field,
  forumId,
  options,
  saved = null,
}: ItemAutoFormComponentProps & {
  /** The topic's forum; while composing, the one chosen in the form. */
  forumId?: number;
  options: PrefixOptions | undefined;
  /** The prefix the topic has: it may stay, also once the forum stops offering it. */
  saved?: null | PrefixLabel;
}) => {
  const { forum } = useDraft();
  const t = useTranslations("@vitnode/forum.topics.form.prefix");
  const { error, formItemId, formMessageId } = useFormField();
  const current = forumId ?? Number(forum);
  const offered = prefixChoicesOf(options, current).usable;
  const { required, usable } = prefixChoicesOf(
    options,
    useFoldForum(current, offered.length > 0),
  );
  const choices =
    saved && usable.every(prefix => prefix.id !== saved.id)
      ? [saved, ...usable]
      : usable;
  const value = choices.find(prefix => prefix.id === field.value) ?? null;
  // A new destination can offer other prefixes, or none at all.
  const obsolete =
    !!options &&
    !!field.value &&
    field.value !== saved?.id &&
    offered.every(prefix => prefix.id !== field.value);
  useEffect(() => {
    if (obsolete) field.onChange(null);
  }, [field, obsolete]);

  if (!choices.length && !error) return null;
  return (
    <div className="flex flex-col gap-2">
      <AutoFormLabel isOptional={!required}>{t("label")}</AutoFormLabel>
      <PrefixSelect
        className="sm:w-fit"
        errorId={error ? formMessageId : undefined}
        id={formItemId}
        label={t("label")}
        none={t(required ? "choose" : "none")}
        onBlur={field.onBlur}
        onChange={prefix => field.onChange(prefix?.id ?? null)}
        options={choices}
        value={value}
      />
      <FormMessage />
    </div>
  );
};
