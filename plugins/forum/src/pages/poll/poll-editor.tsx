import {
  CaretDownIcon,
  PlusIcon,
  TrashIcon,
  CheckSquareIcon,
  RadioButtonIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react/ssr";
import { MotionFeatures } from "@vitnode/core/components/motion-features";
import { Button } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import { Label } from "@vitnode/core/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import { Switch } from "@vitnode/core/components/ui/switch";
import { Textarea } from "@vitnode/core/components/ui/textarea";
import { cn } from "cn";
import { AnimatePresence, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import {
  FORUM_POLL_LIMITS,
  FORUM_POLL_RESULTS,
  type ForumPollResults,
} from "@/polls/contract";

import { FoldReveal } from "../fold-reveal";
import { PollChoices } from "./poll-choices";
import {
  emptyQuestion,
  newOptionKey,
  type PollDraft,
  type PollDraftErrors,
  type QuestionDraft,
} from "./poll-draft";
import { FieldProblem } from "./poll-field-problem";

interface PollEditorProps {
  /** Offer Always only where this forum allows results before a vote. */
  allowResultsBeforeVote?: boolean;
  errors?: PollDraftErrors;
  onChange: (next: PollDraft) => void;
  questionRef?: React.Ref<HTMLTextAreaElement>;
  value: PollDraft;
}

const QuestionEditor = ({
  errors,
  onChange: set,
  questionRef,
  value,
  index,
  remove,
}: {
  errors: PollDraftErrors;
  index?: number;
  onChange: (patch: Partial<QuestionDraft>) => void;
  questionRef?: React.Ref<HTMLTextAreaElement>;
  remove?: () => void;
  value: QuestionDraft;
}) => {
  const id = React.useId();
  const t = useTranslations("@vitnode/forum.polls.editor");
  const multi = value.mode === "multiple";
  return (
    <div
      className={cn("flex min-w-0 flex-col gap-4", remove && "border-t pt-4")}
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <Label className="leading-5" htmlFor={`${id}-question`}>
            {index ? t("question_number", { index }) : t("question.label")}
          </Label>
          {remove && index ? (
            <Button
              size="sm"
              type="button"
              variant="ghost"
              onClick={remove}
              aria-label={t("remove_question", { index })}
            >
              <TrashIcon aria-hidden />
              {t("remove")}
            </Button>
          ) : null}
        </div>
        <Textarea
          aria-describedby={
            errors.question ? `${id}-question-error` : undefined
          }
          aria-invalid={!!errors.question}
          autoComplete="off"
          className="min-h-11 resize-none scroll-mt-24 rounded-lg px-3 py-2.5 leading-relaxed"
          id={`${id}-question`}
          maxLength={FORUM_POLL_LIMITS.questionMax}
          onChange={event => set({ question: event.target.value })}
          placeholder={t("question.placeholder")}
          ref={questionRef}
          rows={1}
          value={value.question}
        />
        <FieldProblem id={`${id}-question-error`} message={errors.question} />
      </div>
      <PollChoices
        errors={errors}
        onChange={options =>
          set({
            options,
            maxChoices: Math.min(value.maxChoices, options.length),
          })
        }
        options={value.options}
      />
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium" id={`${id}-mode`}>
          {t("mode.label")}
        </span>
        <div
          aria-labelledby={`${id}-mode`}
          className="bg-muted text-muted-foreground grid grid-cols-2 gap-1 rounded-lg p-1"
          role="group"
        >
          {(["single", "multiple"] as const).map(mode => {
            const Icon = mode === "single" ? RadioButtonIcon : CheckSquareIcon;
            return (
              <button
                aria-pressed={value.mode === mode}
                className="aria-pressed:bg-card aria-pressed:text-card-foreground focus-visible:ring-ring hover:text-foreground flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md px-1 text-sm font-medium transition-[color,background-color,box-shadow] duration-150 outline-none focus-visible:ring-2 aria-pressed:shadow-xs pointer-coarse:min-h-11"
                key={mode}
                onClick={() => set({ mode })}
                type="button"
              >
                <Icon
                  aria-hidden
                  className="size-4 shrink-0"
                  weight="duotone"
                />
                {t(`mode.${mode}`)}
              </button>
            );
          })}
        </div>
        <FoldReveal open={multi}>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Label htmlFor={`${id}-max`}>{t("max.label")}</Label>
            <NativeSelect
              aria-describedby={
                errors.maxChoices ? `${id}-max-error` : undefined
              }
              aria-invalid={!!errors.maxChoices}
              id={`${id}-max`}
              onChange={event =>
                set({ maxChoices: Number(event.target.value) })
              }
              value={value.maxChoices}
            >
              {value.options.slice(1).map((_, i) => (
                <NativeSelectOption key={String(i + 2)} value={i + 2}>
                  {t("max.option", { count: i + 2 })}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <FieldProblem id={`${id}-max-error`} message={errors.maxChoices} />
        </FoldReveal>
      </div>
    </div>
  );
};

const QuestionReveal = ({ children }: { children: React.ReactNode }) => {
  const present = useIsPresent();
  return (
    <m.div
      className={cn(
        "grid overflow-clip motion-safe:transition-[grid-template-rows] motion-safe:starting:grid-rows-[0fr]",
        present
          ? "grid-rows-[1fr] duration-200 ease-out"
          : "grid-rows-[0fr] duration-150 ease-in-out",
      )}
      inert={!present}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      exit={{ opacity: 0, transition: { duration: 0.16, ease: "easeInOut" } }}
    >
      <div className="min-h-0 overflow-clip">
        <div className="pt-5">{children}</div>
      </div>
    </m.div>
  );
};

/** A controlled poll draft shared by the composer and both editing surfaces. */
export const PollEditor = ({
  allowResultsBeforeVote = true,
  errors = {},
  value,
  onChange,
  questionRef,
}: PollEditorProps) => {
  const t = useTranslations("@vitnode/forum.polls.editor");
  const id = React.useId();

  const [expanded, setOpen] = React.useState(false);
  const more = value.additionalQuestions ?? [];
  const addButton = React.useRef<HTMLButtonElement>(null);
  const set = (patch: Partial<PollDraft>) => onChange({ ...value, ...patch });
  // On submission an invalid setting may be inside the folded panel.
  const revealErrors = React.useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || !Object.keys(errors).length) return;
      if (errors.closesAt || errors.maxChoices || errors.results) setOpen(true);
      const frame = requestAnimationFrame(() =>
        node.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return () => cancelAnimationFrame(frame);
    },
    [errors],
  );
  return (
    <div className="@container flex min-w-0 flex-col gap-5" ref={revealErrors}>
      <div className="min-w-0">
        <QuestionEditor
          errors={errors}
          value={value}
          onChange={set}
          questionRef={questionRef}
          index={more.length ? 1 : undefined}
        />
        <MotionFeatures>
          <AnimatePresence initial={false}>
            {more.map((item, i) => {
              const path = `additionalQuestions.${i}.`;
              const issues = Object.fromEntries(
                Object.entries(errors)
                  .filter(([key]) => key.startsWith(path))
                  .map(([key, message]) => [key.slice(path.length), message]),
              );
              return (
                <QuestionReveal key={item.key}>
                  <QuestionEditor
                    index={i + 2}
                    errors={issues}
                    value={item}
                    onChange={patch =>
                      set({
                        additionalQuestions: more.map(entry =>
                          entry === item ? { ...entry, ...patch } : entry,
                        ),
                      })
                    }
                    remove={() => {
                      set({
                        additionalQuestions: more.filter(
                          entry => entry !== item,
                        ),
                      });
                      requestAnimationFrame(() => addButton.current?.focus());
                    }}
                  />
                </QuestionReveal>
              );
            })}
          </AnimatePresence>
        </MotionFeatures>
      </div>
      <Button
        ref={addButton}
        type="button"
        className="self-start"
        variant="outline"
        disabled={more.length >= FORUM_POLL_LIMITS.questionsMax - 1}
        onClick={() => {
          set({
            additionalQuestions: [
              ...more,
              { ...emptyQuestion(), key: newOptionKey() },
            ],
          });
          requestAnimationFrame(() =>
            addButton.current?.previousElementSibling?.lastElementChild
              ?.querySelector("textarea")
              ?.focus(),
          );
        }}
      >
        <PlusIcon aria-hidden />
        {t("add_question")}
      </Button>
      <div className="border-border border-t pt-2">
        <button
          aria-controls={`${id}-settings`}
          aria-expanded={expanded}
          className="focus-visible:ring-ring hover:text-primary flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-md text-start text-sm font-medium transition-colors outline-none focus-visible:ring-2"
          onClick={() => setOpen(!expanded)}
          type="button"
        >
          <SlidersHorizontalIcon
            aria-hidden
            className="size-4 shrink-0"
            weight="duotone"
          />
          <span className="flex-1">{t("settings")}</span>
          <span className="text-muted-foreground hidden items-center gap-1 font-normal @lg:inline-flex">
            {t(`summary.${value.results}`)}
          </span>
          <CaretDownIcon
            aria-hidden
            className={cn(
              "size-4 shrink-0 motion-safe:transition-transform motion-safe:duration-200",
              expanded && "rotate-180",
            )}
          />
        </button>
        <div
          aria-hidden={!expanded}
          className={cn(
            "grid transition-[grid-template-rows,opacity] ease-in-out motion-reduce:transition-opacity",
            expanded
              ? "grid-rows-[1fr] opacity-100 duration-200"
              : "grid-rows-[0fr] opacity-0 duration-150",
          )}
          id={`${id}-settings`}
          inert={!expanded}
        >
          <div className="min-h-0 overflow-clip">
            <div className="flex flex-col gap-4 px-1 pt-3 pb-1">
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${id}-results`}>{t("results.label")}</Label>
                <NativeSelect
                  aria-describedby={
                    errors.results ? `${id}-results-error` : undefined
                  }
                  aria-invalid={!!errors.results}
                  className="w-full"
                  id={`${id}-results`}
                  onChange={event =>
                    set({ results: event.target.value as ForumPollResults })
                  }
                  value={value.results}
                >
                  {FORUM_POLL_RESULTS.filter(
                    result => allowResultsBeforeVote || result !== "always",
                  ).map(result => (
                    <NativeSelectOption key={result} value={result}>
                      {t(`results.${result}`)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <FieldProblem
                  id={`${id}-results-error`}
                  message={errors.results}
                />
              </div>
              <div>
                <Label className="flex min-h-11 cursor-pointer justify-between gap-4 font-normal">
                  {t("change.label")}
                  <Switch
                    checked={value.allowVoteChange}
                    onCheckedChange={allowVoteChange =>
                      set({ allowVoteChange })
                    }
                  />
                </Label>
                <Label className="flex min-h-11 cursor-pointer justify-between gap-4 font-normal">
                  {t("deadline.label")}
                  <Switch
                    checked={value.hasDeadline}
                    onCheckedChange={hasDeadline => {
                      set({ hasDeadline });
                    }}
                  />
                </Label>
                <FoldReveal
                  className="flex min-w-0 flex-col gap-2 p-1"
                  open={value.hasDeadline}
                >
                  <Label htmlFor={`${id}-deadline`}>
                    {t("deadline.input")}
                  </Label>
                  <Input
                    aria-describedby={`${id}-zone ${id}-deadline-error`}
                    aria-invalid={!!errors.closesAt}
                    className="h-11 max-w-full scroll-mb-28"
                    id={`${id}-deadline`}
                    onChange={event => set({ closesAt: event.target.value })}
                    type="datetime-local"
                    value={value.closesAt}
                  />
                  <p
                    className="text-muted-foreground text-sm leading-relaxed"
                    id={`${id}-zone`}
                  >
                    {t("deadline.zone", {
                      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    })}
                  </p>
                  <FieldProblem
                    id={`${id}-deadline-error`}
                    message={errors.closesAt}
                  />
                </FoldReveal>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
