import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";

import { AutoFormLabel } from "@vitnode/core/components/form/common/label";
import { FormMessage, useFormField } from "@vitnode/core/components/ui/form";
import { useEffect } from "react";
import { useTranslations } from "use-intl";

import { topicPrefixes } from "@/content/prefix";

import type { Forum } from "./forum-data";

import { useDraft } from "./topic-composer";
import { PrefixSelect } from "./topic-prefix";

/** Editor control shared by create and edit. Keep a retired prefix selectable
 * only when it is already on this topic. */
export const TopicPrefixChoice = ({
  field,
  forumId,
  forums,
  saved,
}: ItemAutoFormComponentProps & {
  forumId?: number;
  forums: Forum[];
  saved?: string | null;
}) => {
  const { forum } = useDraft();
  const t = useTranslations("@vitnode/forum.topics.form.prefix");
  const { error, formItemId, formMessageId } = useFormField();
  const selected = forums.find(item => item.id === (forumId ?? Number(forum)));
  const options = topicPrefixes(selected?.metadata.prefixes);
  if (saved && !options.includes(saved)) options.unshift(saved);
  const value = typeof field.value === "string" ? field.value : "";
  const obsolete = value !== "" && !options.includes(value);
  // A new destination can have a different vocabulary, or none at all.
  useEffect(() => {
    if (obsolete) field.onChange(null);
  }, [field, obsolete]);

  if (!options.length && !error) return null;
  return (
    <div className="flex flex-col gap-2">
      <AutoFormLabel isOptional>{t("label")}</AutoFormLabel>
      <PrefixSelect
        id={formItemId}
        label={t("label")}
        none={t("none")}
        options={options}
        errorId={error ? formMessageId : undefined}
        onBlur={field.onBlur}
        onChange={choice => field.onChange(choice || null)}
        value={obsolete ? "" : value}
      />
      <FormMessage />
    </div>
  );
};
