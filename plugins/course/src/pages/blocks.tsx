import {
  ArrowRightIcon,
  ArrowLeftIcon,
  LightbulbIcon,
} from "@phosphor-icons/react/ssr";
import { AutoHeight } from "@vitnode/core/components/ui/auto-height";
import { Button } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import { Textarea } from "@vitnode/core/components/ui/textarea";
import { useId, useState } from "react";
import { useTranslations } from "use-intl";

import type { Block, PublicQuestion } from "@/contracts";

import { AdvancedAnswer } from "@/advanced-questions";
import { Formula, MathText } from "@/expression";
import { TextBlock } from "@/rich-text";

const Example = ({ block }: { block: Block }) => {
  const t = useTranslations("@vitnode/course.learn");
  const [shown, setShown] = useState(0);
  return (
    <div className="bg-muted text-foreground flex flex-col gap-4 rounded-xl p-4 sm:p-6">
      <div className="flex items-center gap-2 text-sm font-medium">
        <LightbulbIcon
          aria-hidden
          weight="duotone"
          className="text-primary size-5"
        />
        {t("example")}
      </div>
      <p className="text-lg font-medium whitespace-pre-wrap">
        <MathText text={block.text} />
      </p>
      <AutoHeight>
        <ol
          className="flex list-decimal flex-col gap-3 ps-6 leading-relaxed"
          aria-live="polite"
        >
          {block.steps.slice(0, shown).map(step => (
            <li
              key={step}
              className="ps-2 whitespace-pre-wrap marker:font-semibold"
            >
              <MathText text={step} />
            </li>
          ))}
        </ol>
      </AutoHeight>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={!shown}
          onClick={() => setShown(n => n - 1)}
        >
          <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
          {t("back_step")}
        </Button>
        <Button
          disabled={shown === block.steps.length}
          onClick={() => setShown(n => n + 1)}
        >
          <ArrowRightIcon aria-hidden className="rtl:rotate-180" />
          {t("next_step")}
        </Button>
      </div>
    </div>
  );
};

/** The same lesson material in the player and in the author's preview. */
export const Material = ({ block }: { block: Block }) => {
  const t = useTranslations("@vitnode/course.learn");
  switch (block.type) {
    case "example":
      return <Example block={block} />;
    case "image":
      return /^(https:\/\/|\/(?![\\/]))/i.test(block.url) ? (
        <a href={block.url} rel="noreferrer" target="_blank">
          <img
            className="mx-auto max-h-96 rounded-lg object-contain"
            src={block.url}
            alt={block.text}
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        </a>
      ) : null;
    case "formula":
      return (
        <p className="text-foreground bg-muted rounded-lg p-3 text-center font-serif text-lg text-balance wrap-anywhere whitespace-pre-wrap tabular-nums sm:p-5 sm:text-2xl">
          <Formula source={block.text} />
        </p>
      );
    case "summary":
      return (
        <aside className="border-primary flex flex-col gap-2 border-s-4 ps-4">
          <h2 className="font-semibold">{t("summary")}</h2>
          <TextBlock text={block.text} />
        </aside>
      );
    case "text":
      return <TextBlock text={block.text} />;
    case "practice":
      return null;
  }
};

/** Input only. Sending, timing and feedback belong to the surrounding learning mode. */
export const Answer = ({
  question,
  value,
  onChange,
  disabled = false,
}: {
  question: PublicQuestion;
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
}) => {
  const t = useTranslations("@vitnode/course.learn");
  const name = useId();
  const many = question.type === "multiple";
  const checked = new Set(value);
  return (
    <fieldset className="flex min-w-0 flex-col gap-3" disabled={disabled}>
      <legend className="mb-4 w-full text-lg leading-relaxed font-medium whitespace-pre-wrap">
        <MathText text={question.prompt} />
      </legend>
      {many && <p className="text-muted-foreground text-sm">{t("multiple")}</p>}
      {question.type === "number" ? (
        <label className="flex flex-wrap items-center gap-2">
          <span className="sr-only">{t("answer")}</span>
          <Input
            className="min-w-0 flex-1 text-base"
            inputMode="decimal"
            autoComplete="off"
            maxLength={100}
            value={value[0] ?? ""}
            onChange={event =>
              onChange(event.target.value ? [event.target.value] : [])
            }
          />
          {question.unit}
        </label>
      ) : question.type === "open" ? (
        <Textarea
          className="min-h-32 text-base"
          maxLength={4000}
          aria-label={t("answer")}
          value={value[0] ?? ""}
          onChange={event =>
            onChange(event.target.value ? [event.target.value] : [])
          }
        />
      ) : question.type !== "single" && !many ? (
        <AdvancedAnswer question={question} value={value} onChange={onChange} />
      ) : (
        question.options.map(option => (
          <label
            key={option}
            className="border-border has-checked:border-primary has-checked:bg-primary/5 hover:bg-muted has-focus-visible:ring-ring flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border p-3 has-focus-visible:ring-2"
          >
            <input
              type={many ? "checkbox" : "radio"}
              checked={checked.has(option)}
              name={name}
              value={option}
              className="accent-primary size-4 shrink-0"
              onChange={event =>
                onChange(
                  many
                    ? event.target.checked
                      ? [...value, option]
                      : value.filter(v => v !== option)
                    : [option],
                )
              }
            />
            <span className="min-w-0">
              <MathText text={option} />
            </span>
          </label>
        ))
      )}
    </fieldset>
  );
};
