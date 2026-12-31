import type { ContentFeedback } from "@vitnode/api/content/feedback";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  StarIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";

/** Public totals plus the signed-in member's selections. */
export interface FeedbackSummary {
  average: number | null;
  ratings: number;
  score: number;
  rating: number | null;
  vote: number | null;
  canRespond: boolean;
}

const choice =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-muted focus-visible:ring-2 disabled:cursor-default disabled:hover:bg-transparent aria-pressed:bg-muted";

/** Independent, reversible star rating and vote controls for a readable record.
 * Pass the viewer's private summary and localized labels. Use an authenticated
 * mutation for onSave, and disable further changes while it runs.
 */
export const FeedbackControls = ({
  summary,
  busy,
  onSave,
  labels: t,
  locale,
}: {
  summary: FeedbackSummary;
  busy: boolean;
  onSave: (change: ContentFeedback) => void;
  labels: Record<
    | "ratingTitle"
    | "voteTitle"
    | "upvote"
    | "downvote"
    | "ratingsCount"
    | "noRatings"
    | "retryFeedback"
    | "errorFeedback"
    | "removeRating"
    | "removeVote"
    | "writeReview",
    string
  >;
  locale: string;
}) => {
  const format = React.useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }),
    [locale],
  );
  const { average, ratings, score, rating, vote, canRespond } = summary;
  return (
    <div
      className="bg-card text-card-foreground flex w-full min-w-0 flex-wrap justify-between gap-4 rounded-xl border p-4"
      aria-busy={busy}
    >
      <section
        className="flex min-w-0 flex-col gap-2"
        aria-label={t.ratingTitle}
      >
        <h3 className="text-sm font-semibold">{t.ratingTitle}</h3>
        <div
          className="flex flex-wrap items-center"
          role="group"
          aria-label={t.ratingTitle}
        >
          {[1, 2, 3, 4, 5].map(value => (
            <button
              aria-label={`${t.ratingTitle} ${value}/5`}
              aria-pressed={rating === value}
              className={choice}
              disabled={!canRespond || busy}
              key={value}
              onClick={() => onSave({ kind: "rating", value })}
              type="button"
            >
              <StarIcon
                aria-hidden
                className={
                  value <= (rating ?? Math.round(average ?? 0))
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-muted-foreground"
                }
                size={24}
                weight={
                  value <= (rating ?? Math.round(average ?? 0))
                    ? "fill"
                    : "regular"
                }
              />
            </button>
          ))}
          {canRespond && rating !== null ? (
            <button
              aria-label={t.removeRating}
              className={choice}
              disabled={busy}
              onClick={() => onSave({ kind: "rating", value: null })}
              title={t.removeRating}
              type="button"
            >
              <XIcon aria-hidden size={16} />
            </button>
          ) : null}
        </div>
        <p
          aria-live="polite"
          className="text-muted-foreground text-sm tabular-nums"
        >
          {average === null
            ? t.noRatings
            : format.format(average) +
              "/5 · " +
              t.ratingsCount +
              " " +
              format.format(ratings)}
        </p>
      </section>
      <section className="flex min-w-0 flex-col gap-2" aria-label={t.voteTitle}>
        <h3 className="text-sm font-semibold">{t.voteTitle}</h3>
        <div className="flex items-center gap-2 rounded-full border">
          <button
            aria-label={vote === 1 ? t.removeVote : t.upvote}
            aria-pressed={vote === 1}
            className={choice}
            disabled={!canRespond || busy}
            onClick={() =>
              onSave({ kind: "vote", value: vote === 1 ? null : 1 })
            }
            type="button"
          >
            <ArrowUpIcon aria-hidden size={20} />
          </button>
          <output className="min-w-8 text-center font-medium tabular-nums">
            {format.format(score)}
          </output>
          <button
            aria-label={vote === -1 ? t.removeVote : t.downvote}
            aria-pressed={vote === -1}
            className={choice}
            disabled={!canRespond || busy}
            onClick={() =>
              onSave({ kind: "vote", value: vote === -1 ? null : -1 })
            }
            type="button"
          >
            <ArrowDownIcon aria-hidden size={20} />
          </button>
        </div>
      </section>
    </div>
  );
};
