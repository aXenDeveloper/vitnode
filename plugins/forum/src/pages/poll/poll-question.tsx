import {
  CaretDownIcon,
  DotsThreeIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";
import { Label } from "@vitnode/core/components/ui/label";
import { Textarea } from "@vitnode/core/components/ui/textarea";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { FORUM_POLL_LIMITS } from "@/polls/contract";

import type { PollDraft, PollDraftErrors, QuestionDraft } from "./poll-draft";

import { PollChoices } from "./poll-choices";
import { patchOptions } from "./poll-draft";
import { FieldProblem } from "./poll-field-problem";
import { PollPick } from "./poll-pick";

type Patch = Partial<Pick<PollDraft, "publicVotes" | "ranked"> & QuestionDraft>;

/** One answer, several, a limit or a ranking, in a single menu. */
const AnswersPick = ({
  canRank,
  index,
  invalid,
  onChange,
  question,
  ranked,
}: {
  canRank: boolean;
  index: number;
  invalid: boolean;
  onChange: (patch: Patch) => void;
  question: QuestionDraft;
  ranked: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.polls.editor.answers");
  const count = question.options.length;
  // From 2 up to one less than all, which "any" already covers.
  const limits = Array.from(
    { length: Math.max(0, count - 2) },
    (_, i) => i + 2,
  );
  const value = ranked
    ? "rank"
    : question.mode === "single"
      ? "single"
      : question.maxChoices >= count
        ? "any"
        : String(question.maxChoices);

  return (
    <PollPick
      invalid={invalid}
      items={[
        { label: t("single"), value: "single" },
        { label: t("any"), value: "any" },
        ...limits.map(limit => ({
          label: t("max", { count: limit }),
          value: String(limit),
        })),
        ...(canRank ? [{ label: t("rank"), value: "rank" }] : []),
      ]}
      label={t("label", { index: index + 1 })}
      onChange={next => {
        if (next === "rank") {
          // A ranking is always anonymous.
          onChange({ mode: "single", publicVotes: false, ranked: true });

          return;
        }
        onChange({
          ...(canRank && { ranked: false }),
          ...(next === "single"
            ? { mode: "single" }
            : {
                maxChoices: next === "any" ? count : Number(next),
                mode: "multiple",
              }),
        });
      }}
      value={value}
    />
  );
};

const QuestionMenu = ({
  index,
  onChange,
  onRemove,
  optional,
}: {
  index: number;
  onChange: (patch: Patch) => void;
  onRemove: () => void;
  optional: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.polls.editor");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={t("question_menu", { index: index + 1 })}
            className="text-muted-foreground -me-2 size-8 shrink-0 pointer-coarse:size-11"
            size="icon"
            type="button"
            variant="ghost"
          />
        }
      >
        <DotsThreeIcon aria-hidden className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {index > 0 ? (
          <>
            <DropdownMenuCheckboxItem
              checked={optional}
              onCheckedChange={next => {
                onChange({ optional: next });
              }}
            >
              {t("optional")}
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuItem onClick={onRemove} variant="destructive">
          <TrashIcon aria-hidden weight="duotone" />
          {t("remove")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** A question's header, which folds it to one line and back. */
const FoldButton = ({
  bodyId,
  index,
  onToggle,
  open,
  question,
}: {
  /** The part of the question it folds. */
  bodyId: string;
  index: number;
  onToggle: () => void;
  open: boolean;
  question: QuestionDraft;
}) => {
  const t = useTranslations("@vitnode/forum.polls.editor");
  const written = question.options.filter(({ label }) => label.trim()).length;

  return (
    <button
      aria-controls={bodyId}
      aria-expanded={open}
      className="focus-visible:ring-ring flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md text-start text-sm outline-none focus-visible:ring-2 pointer-coarse:min-h-11"
      onClick={onToggle}
      type="button"
    >
      <span className="bg-muted text-muted-foreground grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium tabular-nums">
        {index + 1}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">
        {(!open && question.question.trim()) || t("question.label")}
        {question.optional ? (
          <span className="text-muted-foreground ms-2 font-normal">
            {t("optional_hint")}
          </span>
        ) : null}
      </span>
      {open ? null : (
        <span className="text-muted-foreground shrink-0 max-sm:sr-only">
          {t("choice_count", { count: written })}
        </span>
      )}
      <CaretDownIcon
        aria-hidden
        className={cn(
          "text-muted-foreground size-4 shrink-0 motion-safe:transition-transform motion-safe:duration-200",
          open && "rotate-180",
        )}
      />
    </button>
  );
};

/**
 * One question of the poll editor. With others beside it, its header folds it
 * to a line and back; only the author folds a question.
 */
export const PollQuestionEditor = ({
  count,
  errors,
  index,
  onChange,
  onRemove,
  onToggle,
  open,
  optionsMax,
  question,
  questionRef,
  ranked,
}: {
  /** How many questions the poll has. */
  count: number;
  errors: PollDraftErrors;
  index: number;
  onChange: (patch: Patch) => void;
  onRemove: () => void;
  onToggle: () => void;
  open: boolean;
  optionsMax: number;
  question: QuestionDraft;
  questionRef?: React.Ref<HTMLTextAreaElement>;
  ranked: boolean;
}) => {
  const id = React.useId();
  const t = useTranslations("@vitnode/forum.polls.editor");
  const body = React.useRef<HTMLDivElement>(null);
  const many = count > 1;

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex min-h-10 items-center gap-2 pointer-coarse:min-h-11">
        {many ? (
          <>
            <FoldButton
              bodyId={`${id}-body`}
              index={index}
              onToggle={onToggle}
              open={open}
              question={question}
            />
            <QuestionMenu
              index={index}
              onChange={onChange}
              onRemove={onRemove}
              optional={!!question.optional}
            />
          </>
        ) : (
          <Label className="leading-5" htmlFor={`${id}-question`}>
            {t("question.label")}
          </Label>
        )}
      </div>
      <div
        aria-hidden={!open}
        className={cn(
          "grid grid-cols-1 transition-[grid-template-rows,opacity] ease-in-out motion-reduce:transition-opacity",
          open
            ? "grid-rows-[1fr] opacity-100 duration-200"
            : "grid-rows-[0fr] opacity-0 duration-150",
        )}
        id={`${id}-body`}
        inert={!open}
      >
        <div className="-mx-2 min-h-0 min-w-0 overflow-clip px-2" ref={body}>
          <div className="flex flex-col gap-1 pt-1">
            <Textarea
              aria-describedby={
                errors.question ? `${id}-question-error` : undefined
              }
              aria-invalid={!!errors.question}
              aria-label={
                many ? t("question_number", { index: index + 1 }) : undefined
              }
              autoComplete="off"
              className="min-h-11 resize-none scroll-mt-24 scroll-mb-28 rounded-lg px-3 py-2.5 leading-relaxed"
              data-poll-question
              enterKeyHint="next"
              id={`${id}-question`}
              maxLength={FORUM_POLL_LIMITS.questionMax}
              onChange={event => {
                onChange({ question: event.target.value });
              }}
              onKeyDown={event => {
                // The form's own shortcut submits with Ctrl or Cmd.
                if (
                  event.key !== "Enter" ||
                  event.shiftKey ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.nativeEvent.isComposing
                ) {
                  return;
                }
                event.preventDefault();
                body.current
                  ?.querySelector<HTMLInputElement>("ol input")
                  ?.focus();
              }}
              placeholder={t("question.placeholder")}
              ref={questionRef}
              rows={1}
              value={question.question}
            />
            <FieldProblem
              id={`${id}-question-error`}
              message={errors.question ?? errors.optional}
            />
          </div>
          <div className="pt-1 pb-1">
            <PollChoices
              end={
                <AnswersPick
                  canRank={!many}
                  index={index}
                  invalid={!!errors.maxChoices || !!errors.ranked}
                  onChange={onChange}
                  question={question}
                  ranked={ranked}
                />
              }
              errors={errors}
              marker={ranked ? "ranked" : question.mode}
              onChange={options => {
                onChange(patchOptions(question, options));
              }}
              options={question.options}
              optionsMax={optionsMax}
            />
            <FieldProblem
              id={`${id}-answers-error`}
              message={errors.maxChoices ?? errors.ranked}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
