import { GearSixIcon, PlusIcon } from "@phosphor-icons/react/ssr";
import { lazyDrawer } from "@vitnode/core/components/lazy-drawer";
import { MotionFeatures } from "@vitnode/core/components/motion-features";
import { Button } from "@vitnode/core/components/ui/button";
import { cn } from "cn";
import { AnimatePresence, PresenceContext, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { FORUM_POLL_LIMITS } from "@/polls/contract";

import {
  draftQuestions,
  emptyQuestion,
  hasChangedSettings,
  patchQuestion,
  type PollDraft,
  type PollDraftErrors,
  questionErrors,
  questionOf,
  withQuestions,
} from "./poll-draft";
import { FieldProblem } from "./poll-field-problem";
import { PollQuestionEditor } from "./poll-question";
import { usePollDate } from "./use-poll-date";

const { Drawer: PollSettings, prepare: prepareSettings } = lazyDrawer(
  async () => (await import("./poll-settings")).PollSettings,
);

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

const QuestionReveal = ({ children }: { children: React.ReactNode }) => {
  const present = useIsPresent();
  // Only a question added later opens its space; those the editor starts with
  // are there from the first frame.
  const added = React.use(PresenceContext)?.initial !== false;

  return (
    <m.div
      className={cn(
        "-mx-2 grid grid-cols-1 overflow-clip px-2 motion-safe:transition-[grid-template-rows]",
        added && "motion-safe:starting:grid-rows-[0fr]",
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
      <div className="-mx-2 min-h-0 min-w-0 overflow-clip px-2">{children}</div>
    </m.div>
  );
};

/** The settings that differ from a new poll's, in a few words. */
const SettingsSummary = ({ value }: { value: PollDraft }) => {
  const t = useTranslations("@vitnode/forum.polls");
  const format = usePollDate();
  const closes = value.hasDeadline ? format(value.closesAt) : null;
  const opens = value.opensAt ? format(value.opensAt) : null;
  if (!hasChangedSettings(value)) return null;
  const parts = [
    opens && t("rules.opens", { date: opens }),
    closes && t("rules.closes", { date: closes }),
    value.results !== "after_vote" && t(`editor.summary.${value.results}`),
    value.allowVoteChange && t("editor.summary.change"),
    value.publicVotes && t("rules.public_votes"),
    value.shuffle && t("rules.shuffled"),
  ].filter(Boolean);

  return (
    <p className="text-muted-foreground text-sm leading-relaxed">
      {parts.join(" · ")}
    </p>
  );
};

const NO_ERRORS: PollDraftErrors = {};
const SETTINGS_ERRORS = [
  "title",
  "description",
  "opensAt",
  "closesAt",
  "results",
] as const;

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
  const questions = draftQuestions(value);
  const count = questions.length;
  const keys = questions.map(({ key }, index) => key ?? String(index));

  const list = React.useRef<HTMLDivElement>(null);
  const addButton = React.useRef<HTMLButtonElement>(null);
  const [folded, setFolded] = React.useState<ReadonlySet<string>>(new Set());
  // `null` until first opened, so the settings load on request.
  const [settings, setSettings] = React.useState<boolean | null>(null);
  const [shownErrors, setShownErrors] = React.useState(NO_ERRORS);
  // A refused poll opens whatever hides one of its problems.
  if (shownErrors !== errors) {
    setShownErrors(errors);
    const wrong = new Set(
      keys.filter(
        (_, index) => Object.keys(questionErrors(errors, index)).length > 0,
      ),
    );
    if ([...folded].some(key => wrong.has(key))) {
      setFolded(new Set([...folded].filter(key => !wrong.has(key))));
    }
    if (wrong.size === 0 && SETTINGS_ERRORS.some(key => errors[key])) {
      setSettings(true);
    }
  }
  const focusError = React.useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || !Object.keys(errors).length) return;
      const frame = requestAnimationFrame(() =>
        node.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return () => {
        cancelAnimationFrame(frame);
      };
    },
    [errors],
  );

  // Undo puts the question back into the poll as it is by then.
  const latest = React.useRef({ onChange, value });
  const undoToast = React.useRef<null | number | string>(null);
  React.useEffect(() => {
    latest.current = { onChange, value };
  });
  React.useEffect(
    () => () => {
      if (undoToast.current !== null) toast.dismiss(undoToast.current);
    },
    [],
  );

  const add = () => {
    onChange(
      withQuestions(value, [...questions.map(questionOf), emptyQuestion()]),
    );
    requestAnimationFrame(() => {
      const fields = list.current?.querySelectorAll<HTMLElement>(
        "[data-poll-question]",
      );
      fields?.[fields.length - 1]?.focus();
    });
  };

  const remove = (index: number) => {
    const gone = questionOf(questions[index]);
    onChange(
      withQuestions(
        value,
        questions.filter((_, at) => at !== index).map(questionOf),
      ),
    );
    requestAnimationFrame(() => addButton.current?.focus());
    if (!gone.question.trim() && !gone.options.some(o => o.label.trim())) {
      return;
    }
    undoToast.current = toast(t("removed"), {
      action: {
        label: t("undo"),
        onClick: () => {
          const now = latest.current;
          const next = draftQuestions(now.value).map(questionOf);
          if (next.length >= questionsMax) return;
          next.splice(index, 0, gone);
          now.onChange(withQuestions({ ...now.value, ranked: false }, next));
        },
      },
      description:
        gone.question.trim() || t("question_number", { index: index + 1 }),
    });
  };

  return (
    <div className="@container flex min-w-0 flex-col gap-4" ref={focusError}>
      <FieldProblem id={`${id}-poll-error`} message={errors.poll} />
      <div className="min-w-0" ref={list}>
        <MotionFeatures>
          <AnimatePresence initial={false}>
            {questions.map((question, index) => {
              const key = keys[index];

              return (
                <QuestionReveal key={key}>
                  <div
                    className={cn(
                      index > 0 && "border-t pt-2",
                      count > 1 && "pb-2",
                    )}
                  >
                    <PollQuestionEditor
                      count={count}
                      errors={questionErrors(errors, index)}
                      index={index}
                      onChange={patch => {
                        onChange(patchQuestion(value, index, patch));
                      }}
                      onRemove={() => {
                        remove(index);
                      }}
                      onToggle={() => {
                        const next = new Set(folded);
                        if (!next.delete(key)) next.add(key);
                        setFolded(next);
                      }}
                      open={count === 1 || !folded.has(key)}
                      optionsMax={optionsMax}
                      question={question}
                      questionRef={index === 0 ? questionRef : undefined}
                      ranked={index === 0 && !!value.ranked}
                    />
                  </div>
                </QuestionReveal>
              );
            })}
          </AnimatePresence>
        </MotionFeatures>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* A ranking is one question. */}
        {value.ranked ? null : (
          <Button
            className="pointer-coarse:h-11"
            disabled={count >= questionsMax}
            onClick={add}
            ref={addButton}
            type="button"
            variant="outline"
          >
            <PlusIcon aria-hidden />
            {count >= questionsMax
              ? t("question_count", { count, max: questionsMax })
              : t("add_question")}
          </Button>
        )}
        <Button
          aria-haspopup="dialog"
          className="text-muted-foreground hover:text-foreground ms-auto -me-2 px-2 has-[>svg]:px-2 pointer-coarse:h-11"
          onClick={() => {
            setSettings(true);
          }}
          onFocus={prepareSettings}
          onPointerDown={prepareSettings}
          onPointerEnter={prepareSettings}
          type="button"
          variant="ghost"
        >
          <GearSixIcon aria-hidden weight="duotone" />
          {t("settings.action")}
        </Button>
      </div>
      <SettingsSummary value={value} />
      {settings === null ? null : (
        <PollSettings
          allowResultsBeforeVote={allowResultsBeforeVote}
          errors={errors}
          onChange={patch => {
            onChange({ ...value, ...patch });
          }}
          onOpenChange={setSettings}
          open={settings}
          value={value}
        />
      )}
    </div>
  );
};
