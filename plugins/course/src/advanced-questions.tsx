import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import { useId } from "react";
import { useTranslations } from "use-intl";

import type { PublicQuestion } from "@/contracts";

import { Formula, MathText } from "./expression";
import { gapCount } from "./scoring";

interface Props {
  question: PublicQuestion;
  value: string[];
  onChange: (next: string[]) => void;
}

const Order = ({ question, value, onChange }: Props) => {
  const t = useTranslations("@vitnode/course.math");
  const rows = value.length ? value : question.options;
  const move = (index: number, delta: number) => {
    const next = rows.toSpliced(index, 1);
    next.splice(index + delta, 0, rows[index]);
    onChange(next);
  };
  return (
    <>
      <p className="text-muted-foreground text-sm">{t("arrange")}</p>
      <ol className="flex flex-col gap-2" aria-live="polite">
        {rows.map((entry, i) => (
          <li
            className="flex items-center gap-2 rounded-lg border p-2"
            key={entry}
          >
            <span className="text-muted-foreground tabular-nums">{i + 1}.</span>
            <span className="me-auto min-w-0">
              <MathText text={entry} />
            </span>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label={t("up", { entry })}
              disabled={i === 0}
              onClick={() => move(i, -1)}
            >
              <ArrowUpIcon aria-hidden />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label={t("down", { entry })}
              disabled={i === rows.length - 1}
              onClick={() => move(i, 1)}
            >
              <ArrowDownIcon aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
      {!value.length && (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => onChange([...rows])}
        >
          <CheckIcon aria-hidden />
          {t("keep")}
        </Button>
      )}
    </>
  );
};

/** Answers keep slot positions so partially completed sets resume in the same fields. */
export const AdvancedAnswer = ({ question, value, onChange }: Props) => {
  const t = useTranslations("@vitnode/course.math");
  const group = useId();
  const update = (size: number, at: number, text: string) => {
    const next = Array.from({ length: size }, (_, i) =>
      i === at ? text : (value[i] ?? ""),
    );
    onChange(next.some(Boolean) ? next : []);
  };
  switch (question.type) {
    case "ordering":
      return <Order question={question} value={value} onChange={onChange} />;
    case "matching": {
      const labels = question.labels ?? [];
      const selected = new Set(value);
      return labels.map((label, i) => (
        <label
          className="grid min-w-0 gap-2 sm:grid-cols-2 sm:items-center"
          key={label}
        >
          <span className="min-w-0">
            <MathText text={label} />
          </span>
          <NativeSelect
            className="w-full"
            value={value[i] ?? ""}
            onChange={event => update(labels.length, i, event.target.value)}
          >
            <NativeSelectOption value="">{t("choose")}</NativeSelectOption>
            {question.options.map(option => (
              <NativeSelectOption
                key={option}
                disabled={selected.has(option) && value[i] !== option}
                value={option}
              >
                {option}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      ));
    }
    case "gaps": {
      const count = Math.min(20, gapCount(question.prompt));
      return Array.from({ length: count }, (_, i) => {
        const label = t("gap", { n: i + 1 });
        return (
          <label key={label} className="flex flex-wrap items-center gap-3">
            {label}
            <Input
              className="min-w-0 flex-1 text-base"
              maxLength={200}
              value={value[i] ?? ""}
              onChange={event => update(count, i, event.target.value)}
            />
          </label>
        );
      });
    }
    case "boolean":
      return (
        <div className="flex flex-wrap gap-3">
          {(["true", "false"] as const).map(option => (
            <label
              key={option}
              className="border-border has-checked:bg-primary/5 has-checked:border-primary flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-4"
            >
              <input
                type="radio"
                name={group}
                className="accent-primary size-4"
                checked={value[0] === option}
                onChange={() => onChange([option])}
              />
              {t(option)}
            </label>
          ))}
        </div>
      );
    case "formula":
      return (
        <>
          <label className="flex flex-col gap-2 text-sm">
            {t("enter")}
            <Input
              maxLength={200}
              autoComplete="off"
              spellCheck={false}
              value={value[0] ?? ""}
              onChange={event => update(1, 0, event.target.value)}
            />
          </label>
          {value[0] && (
            <p className="text-center text-xl">
              <Formula source={value[0]} />
            </p>
          )}
        </>
      );
    default:
      return null;
  }
};
