import {
  ArrowRightIcon,
  BooksIcon,
  CaretDownIcon,
} from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { useState } from "react";
import { useFormatter, useTranslations } from "use-intl";

import type { History, LearnerState } from "@/contracts";

import { itemHref } from "./shell";

export const blockAnchor = (id: string) =>
  `course-block-${encodeURIComponent(id)}`;

export const ReviewLinks = ({
  courseId,
  reviews,
}: {
  courseId: number;
  reviews: LearnerState["reviews"];
}) => {
  const t = useTranslations("@vitnode/course.learn");
  if (!reviews?.length) return null;
  return (
    <section
      className="bg-primary/5 flex flex-col gap-3 rounded-xl p-5"
      id="course-review"
    >
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <BooksIcon
          className="text-primary size-6"
          weight="duotone"
          aria-hidden
        />
        {t("review")}
      </h2>
      <ul className="divide-y">
        {reviews.map(review => (
          <li key={review.skill}>
            <HrefLink
              href={`${itemHref(courseId, review.itemId)}#${blockAnchor(review.blockId)}`}
              className="flex min-h-12 items-center justify-between gap-3 underline-offset-4 hover:underline"
            >
              {review.skill}
              <ArrowRightIcon
                className="size-4 shrink-0 rtl:rotate-180"
                aria-hidden
              />
            </HrefLink>
          </li>
        ))}
      </ul>
    </section>
  );
};

const SkillScores = ({ attempt }: { attempt: History }) => {
  const totals = new Map<string, { points: number; max: number }>();
  for (const result of attempt.results) {
    if (!result.skill || result.points === null) continue;
    const total = totals.get(result.skill) ?? { points: 0, max: 0 };
    total.max += result.max;
    total.points += result.points;
    totals.set(result.skill, total);
  }
  if (totals.size < 2) return null;
  return (
    <dl className="grid gap-3 border-t p-4 text-sm">
      {Array.from(totals, ([skill, score]) => (
        <div key={skill} className="flex items-center justify-between gap-4">
          <dt>{skill}</dt>
          <dd className="flex items-center gap-2 font-medium tabular-nums">
            <progress
              className="accent-primary hidden h-2 w-24 sm:block"
              aria-label={skill}
              value={score.points}
              max={score.max}
            />
            {score.points}/{score.max}
          </dd>
        </div>
      ))}
    </dl>
  );
};
const Attempt = ({
  attempt,
  expanded,
}: {
  attempt: History;
  expanded: boolean;
}) => {
  const t = useTranslations("@vitnode/course.learn");
  const format = useFormatter();
  const [userChoice, setUserChoice] = useState<boolean>();
  const shown = userChoice ?? expanded;
  return (
    <details
      className="group rounded-xl border"
      open={shown}
      onToggle={event => setUserChoice(event.currentTarget.open)}
    >
      <summary className="flex cursor-pointer flex-wrap items-center gap-3 p-4">
        <div className="me-auto flex flex-col gap-1">
          <h3 className="font-semibold">{attempt.title}</h3>
          <time
            dateTime={attempt.finishedAt}
            className="text-muted-foreground text-sm"
          >
            {format.dateTime(new Date(attempt.finishedAt), {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </time>
        </div>
        <span className="font-semibold tabular-nums">
          {attempt.score}/{attempt.max}
        </span>
        <Badge
          variant={
            attempt.passed === null
              ? "outline"
              : attempt.passed
                ? "success"
                : "warning"
          }
        >
          {attempt.passed === null
            ? t("pending")
            : attempt.passed
              ? t("passed")
              : t("failed")}
        </Badge>
        <CaretDownIcon
          className="size-4 transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      {shown && (
        <>
          <SkillScores attempt={attempt} />
          <ol className="divide-y border-t">
            {attempt.results.map(result => (
              <li
                key={result.questionId}
                className="flex flex-col gap-2 p-4 text-sm leading-relaxed"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      result.status === "correct"
                        ? "success"
                        : result.status === "pending"
                          ? "outline"
                          : "warning"
                    }
                  >
                    {t(result.status)}
                  </Badge>
                  {result.skill}
                  <span className="ms-auto font-medium">
                    {result.points ?? "–"}/{result.max}
                  </span>
                </div>
                <p className="font-medium whitespace-pre-wrap">
                  {result.prompt}
                </p>
                {result.answer.length > 0 && (
                  <p>
                    {t("answer")} · {result.answer.join(", ")}
                  </p>
                )}
                {result.feedback && (
                  <p className="bg-muted text-foreground rounded-lg p-3 whitespace-pre-wrap">
                    {result.feedback}
                  </p>
                )}
                {result.explanation && (
                  <p className="text-muted-foreground whitespace-pre-wrap">
                    {result.explanation}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
    </details>
  );
};
export const Results = ({
  attempts,
  expanded = false,
}: {
  attempts: History[];
  expanded?: boolean;
}) => {
  const t = useTranslations("@vitnode/course.learn");
  if (!attempts.length) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{t("history")}</h2>
      {attempts.map((attempt, i) => (
        <Attempt
          key={attempt.id}
          attempt={attempt}
          expanded={expanded && i === 0}
        />
      ))}
    </section>
  );
};
