import {
  CopyIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import { useId, useState } from "react";
import { useTranslations } from "use-intl";

import type { CourseDraft, Question } from "@/contracts";

import { MathText, Formula } from "@/expression";

import { Choice, Quantity, Text, Toggle, useBuilder } from "./fields";
import { changeOption, inUse, newQuestion } from "./model";

const QuestionEditor = ({
  value,
  change,
}: {
  value: Question;
  change: (next: Question) => void;
}) => {
  const t = useBuilder();
  const math = useTranslations("@vitnode/course.math");
  const group = useId();
  // Keep the focused input mounted when its text changes or a sibling is removed.
  const [choices, setChoices] = useState(() =>
    Array.from({ length: Math.max(value.options.length, 2) }, () =>
      crypto.randomUUID(),
    ),
  );
  const [mistakes, setMistakes] = useState(() =>
    value.mistakes.map(() => crypto.randomUUID()),
  );
  const set = (patch: Partial<Question>) => change({ ...value, ...patch });
  const many = value.type === "multiple";
  const correct = new Set(value.correct);
  return (
    <>
      <div className="grid gap-4 @lg:grid-cols-2">
        <Choice
          label={t("questionType")}
          value={value.type}
          options={[
            ...(["single", "multiple", "number", "open"] as const).map(
              type => [type, t(type)] as const,
            ),
            ...(
              ["matching", "ordering", "gaps", "boolean", "formula"] as const
            ).map(type => [type, math(type)] as const),
          ]}
          onChange={type => {
            const choice = type === "single" || type === "multiple";
            const reuse = choice && (many || value.type === "single");
            if (choice && !reuse)
              setChoices([crypto.randomUUID(), crypto.randomUUID()]);
            set({
              type,
              labels: undefined,
              correct: [],
              unit: "",
              tolerance: 0,
              options: reuse ? value.options : choice ? ["", ""] : [],
            });
          }}
        />
        <Text
          label={t("skill")}
          maxLength={200}
          value={value.skill}
          onChange={skill => set({ skill })}
        />
      </div>
      <Text
        label={t("prompt")}
        multiline
        maxLength={6000}
        value={value.prompt}
        onChange={prompt => set({ prompt })}
      />
      <p className="text-muted-foreground text-sm">{math("inline")}</p>
      {value.prompt.includes("\\(") && (
        <p className="rounded-lg border p-3 whitespace-pre-wrap">
          <MathText text={value.prompt} />
        </p>
      )}
      {value.type === "boolean" && (
        <Choice
          label={t("correct")}
          options={[
            ["", t("choose")],
            ["true", math("true")],
            ["false", math("false")],
          ]}
          value={value.correct[0] ?? ""}
          onChange={entry => set({ correct: entry ? [entry] : [] })}
        />
      )}
      {value.type === "matching" && (
        <Text
          label={math("left")}
          multiline
          maxLength={4020}
          value={value.labels?.join("\n") ?? ""}
          onChange={text => set({ labels: text ? text.split("\n") : [] })}
        />
      )}
      {(value.type === "matching" ||
        value.type === "ordering" ||
        value.type === "gaps" ||
        value.type === "formula") && (
        <>
          <Text
            multiline
            maxLength={4020}
            label={math(`${value.type}Key` as const)}
            value={value.correct.join("\n")}
            onChange={text => {
              const correct = text ? text.split("\n") : [];
              set({
                correct,
                options:
                  value.type === "ordering" || value.type === "matching"
                    ? [...correct].sort()
                    : [],
              });
            }}
          />
          <p className="text-muted-foreground text-sm">{math("limits")}</p>
          {value.type === "formula" && (
            <p className="text-center text-xl">
              <Formula source={value.correct[0] ?? ""} />
            </p>
          )}
        </>
      )}
      {value.type === "number" && (
        <div className="grid gap-4 @xl:grid-cols-3">
          <Text
            label={t("correct")}
            value={value.correct[0] ?? ""}
            maxLength={200}
            onChange={answer => set({ correct: answer ? [answer] : [] })}
          />
          <Text
            label={t("unit")}
            value={value.unit}
            maxLength={200}
            onChange={unit => set({ unit })}
          />
          <Quantity
            label={t("tolerance")}
            value={value.tolerance}
            step="any"
            onChange={tolerance => set({ tolerance })}
          />
        </div>
      )}
      {(many || value.type === "single") && (
        <fieldset className="flex min-w-0 flex-col gap-3">
          <legend className="text-muted-foreground pb-2 text-sm leading-relaxed">
            {t("optionsTip")}
          </legend>
          {value.options.map((option, i) => (
            <div className="flex min-w-0 items-center gap-2" key={choices[i]}>
              <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center">
                <input
                  aria-label={`${t("correct")} ${i + 1}`}
                  checked={correct.has(option)}
                  disabled={!option.trim()}
                  className="accent-primary size-5"
                  name={group}
                  type={many ? "checkbox" : "radio"}
                  onChange={event =>
                    set({
                      correct: !many
                        ? [option]
                        : event.target.checked
                          ? [...value.correct, option]
                          : value.correct.filter(v => v !== option),
                    })
                  }
                />
              </label>
              <Input
                aria-label={`${t("option")} ${i + 1}`}
                maxLength={200}
                placeholder={`${t("option")} ${i + 1}`}
                value={option}
                onChange={event =>
                  change(changeOption(value, i, event.target.value))
                }
              />
              <Button
                type="button"
                size="icon"
                aria-label={t("removeItem", {
                  label: `${t("option")} ${i + 1}`,
                })}
                variant="ghost"
                disabled={value.options.length <= 2}
                onClick={() => {
                  setChoices(choices.toSpliced(i, 1));
                  set({
                    options: value.options.toSpliced(i, 1),
                    correct: value.correct.filter(answer => answer !== option),
                  });
                }}
              >
                <XIcon aria-hidden />
              </Button>
            </div>
          ))}
          <Button
            className="self-start"
            type="button"
            variant="outline"
            disabled={value.options.length >= 20}
            onClick={() => {
              setChoices([...choices, crypto.randomUUID()]);
              set({ options: [...value.options, ""] });
            }}
          >
            <PlusIcon aria-hidden />
            {t("addOption")}
          </Button>
        </fieldset>
      )}
      <Text
        multiline
        label={value.type === "open" ? t("rubric") : t("explanation")}
        maxLength={6000}
        value={value.explanation}
        onChange={explanation => set({ explanation })}
      />
      {value.type !== "open" && (
        <>
          <Text
            multiline
            label={t("hints")}
            value={value.hints.join("\n")}
            onChange={list => set({ hints: list ? list.split("\n") : [] })}
          />
          {value.mistakes.map((mistake, i) => (
            <div
              key={mistakes[i]}
              className="grid gap-3 rounded-xl border p-3 @xl:grid-cols-2"
            >
              <Text
                label={t("mistake")}
                value={mistake.value}
                maxLength={200}
                onChange={next =>
                  set({
                    mistakes: value.mistakes.with(i, {
                      ...mistake,
                      value: next,
                    }),
                  })
                }
              />
              <Text
                label={t("feedback")}
                value={mistake.hint}
                maxLength={6000}
                onChange={hint =>
                  set({
                    mistakes: value.mistakes.with(i, { ...mistake, hint }),
                  })
                }
              />
              <Button
                className="justify-self-start"
                variant="ghost"
                type="button"
                onClick={() => {
                  setMistakes(mistakes.toSpliced(i, 1));
                  set({ mistakes: value.mistakes.toSpliced(i, 1) });
                }}
              >
                <XIcon aria-hidden />
                {t("removeItem", { label: t("mistake") })}
              </Button>
            </div>
          ))}
          <Button
            type="button"
            className="self-start"
            variant="outline"
            disabled={value.mistakes.length >= 20}
            onClick={() => {
              setMistakes([...mistakes, crypto.randomUUID()]);
              set({ mistakes: [...value.mistakes, { value: "", hint: "" }] });
            }}
          >
            <PlusIcon aria-hidden />
            {t("addMistake")}
          </Button>
        </>
      )}
    </>
  );
};

export const Bank = ({
  value,
  change,
  selected,
  select,
}: {
  value: CourseDraft;
  change: (next: CourseDraft) => void;
  selected: string;
  select: (id: string) => void;
}) => {
  const t = useBuilder();
  const current =
    value.questions.find(q => q.id === selected) ?? value.questions[0];
  const add = (question: Question) => {
    change({ ...value, questions: [...value.questions, question] });
    select(question.id);
  };
  return (
    <section className="@container flex min-w-0 flex-col gap-4">
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t("bankTip")}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        {current && (
          <div className="min-w-0 flex-auto">
            <Choice
              label={t("question")}
              value={current.id}
              options={value.questions.map((q, i) => [
                q.id,
                `${i + 1}. ${q.prompt || t("newQuestion")}`,
              ])}
              onChange={select}
            />
          </div>
        )}
        <Button type="button" onClick={() => add(newQuestion())}>
          <PlusIcon aria-hidden />
          {t("newQuestion")}
        </Button>
      </div>
      {current ? (
        <div
          className="bg-card text-card-foreground flex min-w-0 flex-col gap-4 rounded-xl border p-4"
          key={current.id}
        >
          <QuestionEditor
            value={current}
            change={next =>
              change({
                ...value,
                questions: value.questions.map(q =>
                  q.id === current.id ? next : q,
                ),
                reviewIds:
                  next.type === "open"
                    ? value.reviewIds.filter(id => id !== current.id)
                    : value.reviewIds,
              })
            }
          />
          {current.type !== "open" && (
            <Toggle
              label={t("addReview")}
              value={value.reviewIds.includes(current.id)}
              onChange={include =>
                change({
                  ...value,
                  reviewIds: include
                    ? [...value.reviewIds, current.id]
                    : value.reviewIds.filter(id => id !== current.id),
                })
              }
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => add({ ...current, id: crypto.randomUUID() })}
            >
              <CopyIcon aria-hidden weight="duotone" />
              {t("duplicate", { label: t("question").toLocaleLowerCase() })}
            </Button>
            {inUse(value, current.id) ? (
              <p className="text-muted-foreground text-sm leading-relaxed">
                {t("used")}
              </p>
            ) : (
              <ConfirmActionAlertDialog
                title={t("removeTitle", {
                  label: current.prompt.slice(0, 100) || t("question"),
                })}
                description={t("removeDesc")}
                textSubmit={t("remove")}
                onSubmit={({ onClose }) => {
                  onClose();
                  change({
                    ...value,
                    questions: value.questions.filter(q => q.id !== current.id),
                  });
                }}
              >
                <Button type="button" variant="destructive">
                  <TrashIcon aria-hidden weight="duotone" />
                  {t("remove")}
                </Button>
              </ConfirmActionAlertDialog>
            )}
          </div>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {t("blankBank")}
        </p>
      )}
    </section>
  );
};
