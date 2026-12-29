import {
  CheckIcon,
  LightbulbIcon,
  SparkleIcon,
} from "@phosphor-icons/react/ssr";
import { Alert } from "@vitnode/core/components/ui/alert";
import { AutoHeight } from "@vitnode/core/components/ui/auto-height";
import { Button } from "@vitnode/core/components/ui/button";
import { useState } from "react";
import { useTranslations } from "use-intl";

import type { LearnerState, PublicQuestion } from "@/contracts";

import { MathText } from "@/expression";

import type { Dispatch } from "./shell";

import { Answer } from "./blocks";

export const Practice = ({
  question,
  courseId,
  itemId,
  send,
  busy,
  ai,
  review = false,
}: {
  question: PublicQuestion;
  courseId: number;
  itemId: string;
  send: Dispatch;
  busy: boolean;
  ai: boolean;
  review?: boolean;
}) => {
  const t = useTranslations("@vitnode/course.learn");
  const [answer, setAnswer] = useState<string[]>([]);
  const [shown, setShown] = useState(0);
  const [feedback, setFeedback] = useState<LearnerState["feedback"]>();
  const [hint, setHint] = useState("");
  const [pending, setPending] = useState<"practice" | "hint">();
  const [error, setError] = useState("");
  const act = async (type: "practice" | "hint") => {
    setPending(type);
    setError("");
    try {
      const data = await send({
        type,
        courseId,
        itemId,
        questionId: question.id,
        answer,
      });
      if (type === "practice") setFeedback(data.feedback);
      else if (data.hint) setHint(data.hint);
      else setError(t("ai_unavailable"));
    } catch {
      setError(t(type === "hint" ? "ai_unavailable" : "save_error"));
    } finally {
      setPending(undefined);
    }
  };
  return (
    <section className="bg-card text-card-foreground flex flex-col gap-4 rounded-xl border p-4 sm:p-6">
      <h3 className="text-muted-foreground text-sm font-medium">
        {review ? t("review") : t("practice")} · {question.skill}
      </h3>
      <Answer
        question={question}
        value={answer}
        disabled={!!pending}
        onChange={value => {
          setAnswer(value);
          setFeedback(undefined);
        }}
      />
      <div className="flex flex-wrap gap-3">
        <Button
          disabled={
            busy || !answer.length || answer.some(entry => !entry.trim())
          }
          isLoading={pending === "practice"}
          onClick={() => void act("practice")}
        >
          <CheckIcon aria-hidden />
          {t("check")}
        </Button>
        {shown < question.hints.length && (
          <Button variant="outline" onClick={() => setShown(n => n + 1)}>
            <LightbulbIcon aria-hidden weight="duotone" />
            {t("hint")}
          </Button>
        )}
        {ai && (
          <Button
            variant="outline"
            isLoading={pending === "hint"}
            disabled={busy}
            onClick={() => void act("hint")}
          >
            <SparkleIcon aria-hidden weight="duotone" />
            {t("ai")}
          </Button>
        )}
      </div>
      <AutoHeight>
        <div
          className="flex flex-col gap-3 text-sm leading-relaxed"
          aria-live="polite"
        >
          {question.hints.slice(0, shown).map(text => (
            <p
              key={text}
              className="border-primary border-s-2 ps-3 whitespace-pre-wrap"
            >
              <MathText text={text} />
            </p>
          ))}
          {hint && (
            <Alert variant="info">
              <p className="whitespace-pre-wrap">{hint}</p>
              <p className="text-muted-foreground">{t("ai_caution")}</p>
            </Alert>
          )}
          {feedback && (
            <Alert variant={feedback.correct ? "success" : "warning"}>
              <strong>{feedback.correct ? t("correct") : t("wrong")}</strong>
              <MathText text={feedback.message} />
            </Alert>
          )}
          {feedback?.explanation && (
            <details>
              <summary className="cursor-pointer font-medium">
                {t("solution")}
              </summary>
              <p className="whitespace-pre-wrap">
                <MathText text={feedback.explanation} />
              </p>
            </details>
          )}
          {error && <Alert variant="warning">{error}</Alert>}
        </div>
      </AutoHeight>
    </section>
  );
};
