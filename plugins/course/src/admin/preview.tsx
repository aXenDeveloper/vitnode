import {
  ArrowClockwiseIcon,
  CheckIcon,
  TimerIcon,
} from "@phosphor-icons/react/ssr";
import { Alert } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { useEffect, useState } from "react";

import type { CourseDraft, Item, Question } from "@/contracts";

import { MathText } from "@/expression";
import { Answer, Material } from "@/pages/blocks";
import { matches } from "@/scoring";

import { Choice, useBuilder } from "./fields";

const usePreviewClock = (seconds?: number, submitted = false) => {
  const [remaining, setRemaining] = useState(seconds);
  const [started, begin] = useState(false);
  useEffect(() => {
    if (!started || !seconds || submitted) return;
    const end = Date.now() + seconds * 1000;
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setRemaining(left);
      if (!left) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [seconds, started, submitted]);
  return {
    remaining,
    started,
    begin,
    reset: () => {
      begin(false);
      setRemaining(seconds);
    },
  };
};

const PreviewQuestion = ({
  question,
  seconds,
  disabled = false,
}: {
  question?: Question;
  seconds?: number;
  disabled?: boolean;
}) => {
  const t = useBuilder();
  const [answer, setAnswer] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const { remaining, started, begin, reset } = usePreviewClock(
    seconds,
    submitted,
  );
  if (!question) return <Alert variant="warning">{t("choose")}</Alert>;
  const correct = matches(question, answer);
  const finished = submitted || remaining === 0 || disabled;
  return (
    <section className="flex flex-col gap-3 rounded-xl border p-4">
      {seconds && !started ? (
        <Button className="self-start" onClick={() => begin(true)}>
          <TimerIcon aria-hidden weight="duotone" />
          {t("begin")} · {seconds} s
        </Button>
      ) : (
        <>
          {remaining !== undefined && (
            <div>
              <SlidingNumber value={remaining} /> s
            </div>
          )}
          <Answer
            question={question}
            value={answer}
            onChange={setAnswer}
            disabled={finished}
          />
          {finished ? (
            <>
              <Alert variant={correct ? "success" : "info"}>
                <div className="flex flex-col gap-2">
                  <strong>
                    {t(
                      remaining === 0 || disabled
                        ? "expired"
                        : question.type === "open"
                          ? "pending"
                          : correct
                            ? "right"
                            : "wrong",
                    )}
                  </strong>
                  <p>
                    {!correct &&
                      question.mistakes.find(m => m.value === answer[0])?.hint}
                  </p>
                  <p>
                    {question.correct.join(", ")} {question.unit}
                  </p>
                  <p>
                    <MathText text={question.explanation} />
                  </p>
                </div>
              </Alert>
              {!disabled && (
                <Button
                  className="self-start"
                  variant="outline"
                  onClick={() => {
                    setSubmitted(false);
                    setAnswer([]);
                    reset();
                  }}
                >
                  <ArrowClockwiseIcon aria-hidden />
                  {t("restart")}
                </Button>
              )}
            </>
          ) : (
            <Button
              className="self-start"
              disabled={!answer.length}
              onClick={() => setSubmitted(true)}
            >
              <CheckIcon aria-hidden />
              {t("check")}
            </Button>
          )}
        </>
      )}
    </section>
  );
};

/** One local deadline for all mock exam questions. No learner work is created. */
const ExamPreview = ({
  item,
  bank,
}: {
  item: Item;
  bank: Map<string, Question>;
}) => {
  const t = useBuilder();
  const { remaining, started, begin, reset } = usePreviewClock(item.seconds);
  if (!started)
    return (
      <Button className="self-start" onClick={() => begin(true)}>
        <TimerIcon aria-hidden weight="duotone" />
        {t("begin")} · {item.seconds} s
      </Button>
    );
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <span role="timer">
          <SlidingNumber value={remaining ?? 0} /> s
        </span>
        <Button variant="outline" onClick={reset}>
          <ArrowClockwiseIcon aria-hidden />
          {t("restart")}
        </Button>
      </div>
      {item.questions.map(row => (
        <PreviewQuestion
          key={row.questionId}
          question={bank.get(row.questionId)}
          disabled={remaining === 0}
        />
      ))}
    </>
  );
};

export const Preview = ({ draft }: { draft: CourseDraft }) => {
  const t = useBuilder();
  const items = draft.sections.flatMap(section => section.items);
  const [selected, select] = useState("");
  const item = items.find(row => row.id === selected) ?? items[0];
  const bank = new Map(draft.questions.map(q => [q.id, q]));
  if (!item) return <p>{t("previewEmpty")}</p>;
  return (
    <div className="flex min-w-0 flex-col gap-5 wrap-anywhere">
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t("previewTip")}
      </p>
      <Choice
        label={t("curriculum")}
        value={item.id}
        options={items.map((row, i) => [
          row.id,
          `${i + 1}. ${row.title || t(row.type)}`,
        ])}
        onChange={select}
      />
      <article
        key={item.id}
        className="bg-card text-card-foreground flex min-w-0 flex-col gap-6 rounded-xl border p-4 sm:p-6"
      >
        <h2 className="text-xl font-semibold text-balance">{item.title}</h2>
        {item.type === "exam" && (
          <span>
            {t("examLimit")} · {item.seconds} s
          </span>
        )}
        {item.blocks.map(block =>
          block.type === "practice" ? (
            <PreviewQuestion
              key={block.id}
              question={bank.get(block.questionId)}
            />
          ) : (
            <Material key={block.id} block={block} />
          ),
        )}
        {item.type === "exam" ? (
          <ExamPreview item={item} bank={bank} />
        ) : (
          item.questions.map(row => (
            <PreviewQuestion
              key={row.questionId}
              question={bank.get(row.questionId)}
              seconds={item.type === "training" ? row.seconds : undefined}
            />
          ))
        )}
      </article>
    </div>
  );
};
