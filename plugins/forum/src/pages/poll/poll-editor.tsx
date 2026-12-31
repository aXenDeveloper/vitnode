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
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@vitnode/core/components/ui/toggle-group";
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
  questionsMax?: number;
  optionsMax?: number;
  /** Offer Always only where this forum allows results before a vote. */
  allowResultsBeforeVote?: boolean;
  errors?: PollDraftErrors;
  onChange: (next: PollDraft) => void;
  questionRef?: React.Ref<HTMLTextAreaElement>;
  value: PollDraft;
}

const QuestionEditor = ({
  optionsMax,
  ranked,
  errors,
  onChange: set,
  questionRef,
  value,
  index,
  remove,
}: {
  errors: PollDraftErrors;
  ranked?: boolean;
  optionsMax?: number;
  index?: number;
  onChange: (patch: Partial<QuestionDraft>) => void;
  questionRef?: React.Ref<HTMLTextAreaElement>;
  remove?: () => void;
  value: QuestionDraft;
}) => {
  const id = React.useId();
  const t = useTranslations("@vitnode/forum.polls.editor");
  const multi = value.mode === "multiple";
  const maxChoiceCounts = Array.from(
    { length: value.options.length - 1 },
    (_, i) => i + 2,
  );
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
      {remove ? (
        <Label className="flex min-h-11 cursor-pointer justify-between gap-4 font-normal">
          {t("optional")}
          <Switch
            checked={!!value.optional}
            onCheckedChange={optional => set({ optional })}
          />
        </Label>
      ) : null}
      <PollChoices
        optionsMax={optionsMax}
        errors={errors}
        onChange={options =>
          set({
            options,
            maxChoices: Math.min(value.maxChoices, options.length),
          })
        }
        options={value.options}
      />
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">
          {t("choice_images")}
        </summary>
        {value.options.map((option, i) => (
          <div className="flex flex-col gap-1 pt-2" key={option.key}>
            <Label htmlFor={id + "-image-" + String(i)}>
              {option.label.trim() || t("options.item", { index: i + 1 })}
            </Label>
            <Input
              placeholder="/poll-images/photo.webp"
              id={id + "-image-" + String(i)}
              value={option.image ?? ""}
              maxLength={220}
              onChange={event =>
                set({
                  options: value.options.map(entry =>
                    entry.key === option.key
                      ? {
                          ...entry,
                          image: event.target.value.trim()
                            ? event.target.value.trim()
                            : undefined,
                        }
                      : entry,
                  ),
                })
              }
            />
            <FieldProblem
              id={id + "-image-error-" + String(i)}
              message={errors["options." + String(i) + ".image"]}
            />
          </div>
        ))}
      </details>
      {!ranked ? (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium" id={`${id}-mode`}>
            {t("mode.label")}
          </span>
          <ToggleGroup
            aria-labelledby={`${id}-mode`}
            className="grid w-full grid-cols-2"
            value={[value.mode]}
            onValueChange={([mode]) => {
              if (mode === "single" || mode === "multiple") set({ mode });
            }}
          >
            {(["single", "multiple"] as const).map(mode => {
              const Icon =
                mode === "single" ? RadioButtonIcon : CheckSquareIcon;
              return (
                <ToggleGroupItem
                  className="h-auto min-h-9 min-w-0 px-1 whitespace-normal pointer-coarse:min-h-11"
                  key={mode}
                  value={mode}
                >
                  <Icon aria-hidden weight="duotone" />
                  {t(`mode.${mode}`)}
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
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
                {maxChoiceCounts.map(count => (
                  <NativeSelectOption key={count} value={count}>
                    {t("max.option", { count })}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <FieldProblem id={`${id}-max-error`} message={errors.maxChoices} />
          </FoldReveal>
        </div>
      ) : null}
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

const NO_ERRORS: PollDraftErrors = {};

/** A controlled poll draft shared by the composer and both editing surfaces. */
export const PollEditor = ({
  questionsMax = FORUM_POLL_LIMITS.questionsMax,
  optionsMax = FORUM_POLL_LIMITS.optionsMax,
  allowResultsBeforeVote = true,
  errors = NO_ERRORS,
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
      if (
        errors.title ||
        errors.description ||
        errors.opensAt ||
        errors.closesAt ||
        errors.maxChoices ||
        errors.results
      )
        setOpen(true);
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
        <FieldProblem id={`${id}-poll-error`} message={errors.poll} />
        <QuestionEditor
          ranked={value.ranked}
          optionsMax={optionsMax}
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
                    optionsMax={optionsMax}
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
      {!more.length && !value.publicVotes ? (
        <Label className="flex items-center justify-between gap-2">
          {t("ranked")}
          <Switch
            checked={!!value.ranked}
            onCheckedChange={ranked => set({ ranked })}
          />
        </Label>
      ) : null}
      <Button
        ref={addButton}
        type="button"
        className="self-start"
        variant="outline"
        disabled={!!value.ranked || more.length >= questionsMax - 1}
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
                <Label htmlFor={`${id}-title`}>{t("heading")}</Label>
                <Input
                  id={`${id}-title`}
                  maxLength={160}
                  value={value.title ?? ""}
                  onChange={event => set({ title: event.target.value })}
                />
                <FieldProblem id={`${id}-title-error`} message={errors.title} />
                <Label htmlFor={`${id}-description`}>{t("description")}</Label>
                <Textarea
                  id={`${id}-description`}
                  maxLength={500}
                  rows={2}
                  value={value.description ?? ""}
                  onChange={event => set({ description: event.target.value })}
                />
                <FieldProblem
                  id={`${id}-description-error`}
                  message={errors.description}
                />
                <Label htmlFor={`${id}-start`}>{t("start")}</Label>
                <Input
                  type="datetime-local"
                  id={`${id}-start`}
                  aria-invalid={!!errors.opensAt}
                  value={value.opensAt ?? ""}
                  onChange={event => set({ opensAt: event.target.value })}
                />
                <FieldProblem
                  id={`${id}-start-error`}
                  message={errors.opensAt}
                />
                <Label className="flex min-h-11 cursor-pointer justify-between gap-4 font-normal">
                  {t("public_votes")}
                  <Switch
                    disabled={!!value.ranked}
                    checked={!!value.publicVotes}
                    onCheckedChange={publicVotes => set({ publicVotes })}
                  />
                </Label>
                <Label className="flex min-h-11 cursor-pointer justify-between gap-4 font-normal">
                  {t("shuffle")}
                  <Switch
                    checked={!!value.shuffle}
                    onCheckedChange={shuffle => set({ shuffle })}
                  />
                </Label>
              </div>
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
