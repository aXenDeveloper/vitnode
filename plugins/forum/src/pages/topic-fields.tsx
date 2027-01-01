import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";

import {
  answerOf,
  choicesOf,
  questionsFor,
  readAnswers,
  readQuestionForm,
  TEMPLATE_KEY,
  validAnswers,
} from "@vitnode/api/content/containers/questions";
import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import { FormMessage } from "@vitnode/core/components/ui/form";
import { Input } from "@vitnode/core/components/ui/input";
import { NativeSelect } from "@vitnode/core/components/ui/native-select";
import {
  RadioGroup,
  RadioGroupItem,
} from "@vitnode/core/components/ui/radio-group";
import { Switch } from "@vitnode/core/components/ui/switch";
import { Textarea } from "@vitnode/core/components/ui/textarea";
import { useTranslations } from "use-intl";

import type { Forum } from "./forum-data";

/** Project only the current forum's answers. A forum change never forwards unrelated values. */
export function topicAnswersFor(config: unknown, raw: unknown) {
  const values = readAnswers(raw) ?? {};
  const form = readQuestionForm(config);
  if (!form) return { value: null, valid: false };
  const { questions, template } = questionsFor(form, values);
  const entries = questions.flatMap(q => {
    const value = answerOf(values, q.id).trim();
    if (q.type === "switch" && !value) return [[q.id, "no"]];
    return value ? [[q.id, value]] : [];
  });
  if (template) entries.unshift([TEMPLATE_KEY, template.id]);
  const result = entries.length
    ? JSON.stringify(Object.fromEntries(entries))
    : null;
  return { value: result, valid: validAnswers(config, result) };
}

/** The questions the forum asks in a topic, or `null` when it asks none. */
const forumQuestions = (forums: Forum[], forumId: number | undefined) => {
  const form = readQuestionForm(
    forums.find(item => item.id === forumId)?.metadata.topicFields,
  );

  return form?.fields.length || form?.templates.length ? form : null;
};

/** For the field's `hidden`. */
export const asksNoQuestions = (forums: Forum[], forumId: number): boolean =>
  forumQuestions(forums, forumId) === null;

export const TopicFields = ({
  field,
  forums,
  forumId,
}: Pick<ItemAutoFormComponentProps, "field"> & {
  forums: Forum[];
  forumId?: number;
}) => {
  const t = useTranslations("@vitnode/forum.topics.custom");

  const form = forumQuestions(forums, forumId);
  const values = readAnswers(field.value) ?? {};
  if (!form) return null;
  const { questions, template } = questionsFor(form, values);
  const select = (id: string) => {
    const shared = form.fields.map(q => [q.id, answerOf(values, q.id)]);
    field.onChange(
      JSON.stringify({ ...Object.fromEntries(shared), [TEMPLATE_KEY]: id }),
    );
  };

  return (
    <fieldset className="bg-muted/30 flex min-w-0 flex-col gap-4 rounded-xl border p-4">
      <legend className="px-1 text-sm font-medium">{t("title")}</legend>
      <p className="text-muted-foreground text-sm">{t("visibility")}</p>
      {form.templates.length ? (
        <RadioGroup
          aria-label={t("template")}
          aria-required="true"
          value={template?.id ?? ""}
          onValueChange={id => {
            if (typeof id === "string" && id !== template?.id) select(id);
          }}
        >
          {form.templates.map(item => (
            <label
              key={item.id}
              className="bg-background has-checked:border-primary flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-3"
            >
              <RadioGroupItem value={item.id} className="mt-0.5" />
              <span className="grid min-w-0 gap-1 text-sm wrap-anywhere">
                <span className="font-medium">{item.name}</span>
                {item.description ? (
                  <span className="text-muted-foreground">
                    {item.description}
                  </span>
                ) : null}
              </span>
            </label>
          ))}
        </RadioGroup>
      ) : null}
      {questions.map(q => {
        const value = answerOf(values, q.id);
        const change = (next: string) => {
          const answers = Object.fromEntries(
            questions.map(item => [item.id, answerOf(values, item.id)]),
          );
          if (template) answers[TEMPLATE_KEY] = template.id;
          field.onChange(JSON.stringify({ ...answers, [q.id]: next }));
        };
        const label = (
          <span className="text-sm font-medium wrap-anywhere">
            {q.label}
            {q.required ? " *" : ""}
            {q.hint ? (
              <span className="text-muted-foreground block font-normal">
                {q.hint}
              </span>
            ) : null}
          </span>
        );
        if (q.type === "switch") {
          return (
            <label
              className="flex items-center justify-between gap-3"
              key={q.id}
            >
              {label}
              <Switch
                checked={value === "yes"}
                onCheckedChange={checked => change(checked ? "yes" : "no")}
              />
            </label>
          );
        }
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
                placeholder={q.placeholder}
                maxLength={1000}
                minRows={2}
                onChange={event => change(event.target.value)}
              />
            ) : (
              <Input
                aria-required={q.required}
                type={q.type}
                step={q.type === "number" ? "any" : undefined}
                placeholder={q.placeholder}
                maxLength={q.type === "number" ? 24 : 200}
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
