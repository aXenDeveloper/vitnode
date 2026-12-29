import type { Question } from "@vitnode/api/content/containers/questions";

import {
  MAX_QUESTIONS,
  questionKinds,
  readQuestions,
} from "@vitnode/api/content/containers/questions";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

export const QuestionEditor = ({
  field,
  label,
}: Pick<ItemAutoFormComponentProps, "field"> & { label: string }) => {
  const t = useTranslations("core.containers.questions");
  const questions = readQuestions(field.value);
  if (!questions) return <p role="alert">{t("invalid")}</p>;
  const save = (next: Question[]) =>
    field.onChange(next.length ? JSON.stringify(next) : "");
  const change = (id: string, patch: Partial<Question>) =>
    save(questions.map(q => (q.id === id ? { ...q, ...patch } : q)));

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <p className="text-muted-foreground text-sm">{t("visibility")}</p>
      {questions.map((q, index) => (
        <div
          className="flex min-w-0 flex-col gap-3 rounded-xl border p-3"
          key={q.id}
        >
          <label className="grid gap-1.5 text-sm font-medium">
            {t("label", { number: index + 1 })}
            <Input
              value={q.label}
              maxLength={80}
              onBlur={field.onBlur}
              onChange={event => change(q.id, { label: event.target.value })}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t("type")}
            <NativeSelect
              className="w-full"
              value={q.type}
              onChange={event =>
                change(q.id, { type: event.target.value as Question["type"] })
              }
            >
              {questionKinds.map(kind => (
                <option key={kind} value={kind}>
                  {t(kind)}
                </option>
              ))}
            </NativeSelect>
          </label>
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={q.required}
                onCheckedChange={checked => change(q.id, { required: checked })}
              />
              {t("required")}
            </label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => save(questions.filter(item => item.id !== q.id))}
            >
              {t("remove")}
            </Button>
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={questions.length >= MAX_QUESTIONS}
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
        {t("add")}
      </Button>
      <FormMessage />
    </fieldset>
  );
};
