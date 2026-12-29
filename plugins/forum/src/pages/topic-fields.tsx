import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";

import {
  answerOf,
  choicesOf,
  readAnswers,
  readQuestions,
  validAnswers,
} from "@vitnode/api/content/containers/questions";
import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import { FormMessage } from "@vitnode/core/components/ui/form";
import { Input } from "@vitnode/core/components/ui/input";
import { NativeSelect } from "@vitnode/core/components/ui/native-select";
import { Textarea } from "@vitnode/core/components/ui/textarea";
import { useTranslations } from "use-intl";

import type { Forum } from "./forum-data";

/** Project only the current forum's answers. A forum change never forwards unrelated values. */
export function topicAnswersFor(config: unknown, raw: unknown) {
  const values = readAnswers(raw) ?? {};
  const entries = (readQuestions(config) ?? []).flatMap(q => {
    const value = answerOf(values, q.id).trim();
    return value ? [[q.id, value]] : [];
  });
  const result = entries.length
    ? JSON.stringify(Object.fromEntries(entries))
    : null;
  return { value: result, valid: validAnswers(config, result) };
}

export const TopicFields = ({
  field,
  forums,
  forumId,
}: Pick<ItemAutoFormComponentProps, "field"> & {
  forums: Forum[];
  forumId?: number;
}) => {
  const t = useTranslations("@vitnode/forum.topics.custom");

  const config = forums.find(item => item.id === forumId)?.metadata.topicFields;
  const questions = readQuestions(config);
  const values = readAnswers(field.value) ?? {};
  if (!questions?.length) return null;

  return (
    <fieldset className="bg-muted/30 flex min-w-0 flex-col gap-4 rounded-xl border p-4">
      <legend className="px-1 text-sm font-medium">{t("title")}</legend>
      <p className="text-muted-foreground text-sm">{t("visibility")}</p>
      {questions.map(q => {
        const value = answerOf(values, q.id);
        const change = (next: string) => {
          const answers = Object.fromEntries(
            questions.map(item => [item.id, answerOf(values, item.id)]),
          );
          field.onChange(JSON.stringify({ ...answers, [q.id]: next }));
        };
        const label = (
          <span className="text-sm font-medium wrap-anywhere">
            {q.label}
            {q.required ? " *" : ""}
          </span>
        );
        if (q.type === "checkbox") {
          return (
            <label className="flex items-center gap-2" key={q.id}>
              <Checkbox
                aria-required={q.required}
                checked={value === "yes"}
                onCheckedChange={checked => change(checked ? "yes" : "")}
              />
              {label}
            </label>
          );
        }

        return (
          <label className="grid min-w-0 gap-1.5" key={q.id}>
            {label}
            {q.type === "choice" ? (
              <NativeSelect
                className="w-full"
                aria-required={q.required}
                value={value}
                onChange={event => change(event.target.value)}
              >
                <option value="">{t("choose")}</option>
                {choicesOf(q).map(option => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </NativeSelect>
            ) : q.type === "paragraph" ? (
              <Textarea
                aria-required={q.required}
                value={value}
                maxLength={1000}
                minRows={2}
                onChange={event => change(event.target.value)}
              />
            ) : (
              <Input
                aria-required={q.required}
                type={q.type}
                step={q.type === "number" ? "any" : undefined}
                maxLength={200}
                value={value}
                onChange={event => change(event.target.value)}
              />
            )}
          </label>
        );
      })}
      <FormMessage />
    </fieldset>
  );
};
