import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";

import { AutoFormLabel } from "@vitnode/core/components/form/common/label";
import { FormMessage, useFormField } from "@vitnode/core/components/ui/form";
import { useEffect } from "react";
import { useTranslations } from "use-intl";

import { topicPrefixes } from "@/content/prefix";

import type { Forum } from "./forum-data";

import { useDraft } from "./topic-composer";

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
      <select
        aria-describedby={error ? formMessageId : undefined}
        aria-invalid={!!error}
        className="bg-background text-foreground border-input focus-visible:ring-ring h-11 w-full min-w-0 rounded-lg border px-3 text-base outline-none focus-visible:ring-2"
        id={formItemId}
        name={field.name}
        onBlur={field.onBlur}
        onChange={event => field.onChange(event.target.value || null)}
        value={obsolete ? "" : value}
      >
        <option value="">{t("none")}</option>
        {options.map(label => (
          <option key={label} value={label}>
            {label}
          </option>
        ))}
      </select>
      <FormMessage />
    </div>
  );
};
