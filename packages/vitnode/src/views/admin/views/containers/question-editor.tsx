import type {
  Question,
  QuestionForm,
  QuestionTemplate,
} from "@vitnode/api/content/containers/questions";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import {
  MAX_QUESTIONS,
  MAX_TEMPLATES,
  questionKinds,
  readQuestionForm,
} from "@vitnode/api/content/containers/questions";
import { useState } from "react";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormMessage, useFormField } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

const Fields = ({
  questions,
  limit,
  save,
}: {
  questions: Question[];
  limit: number;
  save: (next: Question[]) => void;
}) => {
  const t = useTranslations("core.containers.questions");
  const move = (from: number, to: number) => {
    const next = [...questions];
    next.splice(from, 1);
    next.splice(to, 0, questions[from]);
    save(next);
  };
  const change = (id: string, patch: Partial<Question>) =>
    save(questions.map(q => (q.id === id ? { ...q, ...patch } : q)));

  return (
    <>
      {questions.map((q, index) => (
        <div
          className="grid min-w-0 gap-3 rounded-xl border p-3 @lg/questions:grid-cols-2"
          key={q.id}
        >
          <label className="grid gap-1.5 text-sm font-medium">
            {t("label", { number: index + 1 })}
            <Input
              value={q.label}
              maxLength={80}
              onChange={event => change(q.id, { label: event.target.value })}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t("type")}
            <NativeSelect
              className="w-full"
              value={q.type}
              onChange={event =>
                change(q.id, {
                  type: event.target.value as Question["type"],
                  required:
                    event.target.value === "switch" ? false : q.required,
                })
              }
            >
              {questionKinds.map(kind => (
                <option key={kind} value={kind}>
                  {t(kind)}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t("hint")}
            <Input
              value={q.hint ?? ""}
              maxLength={200}
              onChange={event => change(q.id, { hint: event.target.value })}
            />
          </label>
          {q.type === "text" ||
          q.type === "paragraph" ||
          q.type === "number" ? (
            <label className="grid gap-1.5 text-sm font-medium">
              {t("placeholder")}
              <Input
                value={q.placeholder ?? ""}
                maxLength={100}
                onChange={event =>
                  change(q.id, { placeholder: event.target.value })
                }
              />
            </label>
          ) : null}
          {q.type === "choice" ? (
            <label className="grid gap-1.5 text-sm font-medium">
              {t("options")}
              <Input
                value={q.options ?? ""}
                maxLength={400}
                onChange={event =>
                  change(q.id, { options: event.target.value })
                }
              />
            </label>
          ) : null}
          <div className="col-span-full flex flex-wrap items-center justify-between gap-2">
            {q.type !== "switch" ? (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={q.required}
                  onCheckedChange={checked =>
                    change(q.id, { required: checked })
                  }
                />
                {t("required")}
              </label>
            ) : null}
            <div className="flex flex-wrap items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("up", { number: index + 1 })}
                disabled={index === 0}
                onClick={() => move(index, index - 1)}
              >
                <ArrowUpIcon aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("down", { number: index + 1 })}
                disabled={index === questions.length - 1}
                onClick={() => move(index, index + 1)}
              >
                <ArrowDownIcon aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => save(questions.filter(item => item.id !== q.id))}
              >
                <TrashIcon aria-hidden="true" weight="duotone" />
                {t("remove")}
              </Button>
            </div>
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={questions.length >= limit}
        onClick={() =>
          save([
            ...questions,
            {
              id: crypto.randomUUID(),
              label: "",
              type: "text",
              required: false,
            },
          ])
        }
      >
        <PlusIcon aria-hidden="true" />
        {t("add")}
      </Button>
    </>
  );
};

export const QuestionEditor = ({
  field,
  label,
}: Pick<ItemAutoFormComponentProps, "field"> & {
  /** Left out where a settings row already shows it. */
  label?: string;
}) => {
  const t = useTranslations("core.containers.questions");
  const { formItemId } = useFormField();
  const [tooLarge, setTooLarge] = useState(false);
  const form = readQuestionForm(field.value);
  if (!form) return <p role="alert">{t("invalid")}</p>;
  const { fields, templates } = form;
  const save = (next: QuestionForm) => {
    const value = next.templates.length
      ? JSON.stringify(next)
      : next.fields.length
        ? JSON.stringify(next.fields)
        : "";
    setTooLarge(value.length > 16000);
    if (value.length <= 16000) field.onChange(value);
  };
  const change = (id: string, patch: Partial<QuestionTemplate>) =>
    save({
      fields,
      templates: templates.map(item =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    });
  const longest = Math.max(0, ...templates.map(item => item.fields.length));

  return (
    <fieldset
      aria-labelledby={label ? undefined : `${formItemId}-label`}
      className="@container/questions flex min-w-0 flex-col gap-3"
    >
      {label ? (
        <legend className="mb-1 text-sm font-medium">{label}</legend>
      ) : null}
      <p className="text-muted-foreground text-sm">{t("visibility")}</p>
      <p className="text-sm font-medium">{t("shared")}</p>
      <Fields
        questions={fields}
        limit={MAX_QUESTIONS - longest}
        save={next => save({ fields: next, templates })}
      />
      <p className="text-muted-foreground text-sm">{t("templates")}</p>
      {templates.map(item => (
        <details key={item.id} open className="min-w-0 rounded-xl border p-3">
          <summary className="cursor-pointer text-sm font-medium wrap-anywhere">
            {item.name || t("name")}
          </summary>
          <div className="mt-3 flex min-w-0 flex-col gap-3">
            <label className="grid gap-1.5 text-sm font-medium">
              {t("name")}
              <Input
                value={item.name}
                maxLength={80}
                onChange={event =>
                  change(item.id, { name: event.target.value })
                }
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              {t("description")}
              <Input
                value={item.description}
                maxLength={200}
                onChange={event =>
                  change(item.id, { description: event.target.value })
                }
              />
            </label>
            <Fields
              questions={item.fields}
              limit={MAX_QUESTIONS - fields.length}
              save={next => change(item.id, { fields: next })}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                save({
                  fields,
                  templates: templates.filter(other => other.id !== item.id),
                })
              }
            >
              <TrashIcon aria-hidden="true" weight="duotone" />
              {t("remove_template")}
            </Button>
          </div>
        </details>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={templates.length >= MAX_TEMPLATES}
        onClick={() =>
          save({
            fields,
            templates: [
              ...templates,
              {
                id: crypto.randomUUID(),
                name: "",
                description: "",
                fields: [],
              },
            ],
          })
        }
      >
        <PlusIcon aria-hidden="true" />
        {t("add_template")}
      </Button>
      {tooLarge ? <p role="alert">{t("too_large")}</p> : null}
      <FormMessage />
    </fieldset>
  );
};
