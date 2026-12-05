import type { ContentTarget } from "@vitnode/api/content/target";

import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { TooltipWithContent } from "@/components/ui/tooltip";

import type { ReactionsCatalog, ReactionSummary } from "./query";

import { useSessionQuery } from "../auth/session-query";
import { RouteMessages } from "../i18n/route-messages";
import {
  reactionsCatalogQueryOptions,
  reactionSummaryQueryOptions,
} from "./query";

/**
 * The points of one item's reactions: each reaction's count times its points
 * from the catalog (AdminCP → Reactions). Disabled reactions are not in the
 * summary, so they add nothing. Universal.
 */
export const reactionPoints = (
  summary: Pick<ReactionSummary, "counts">,
  catalog: Pick<ReactionsCatalog, "items">,
): number => {
  const pointsOf = new Map(catalog.items.map(item => [item.code, item.points]));

  return summary.counts.reduce(
    (sum, { code, count }) => sum + count * (pointsOf.get(code) ?? 0),
    0,
  );
};

const PointsBadge = ({
  className,
  value,
}: {
  className?: string;
  value: number;
}) => {
  const t = useTranslations("core.reactions.points");
  const format = useFormatter();
  const locale = useLocale();
  const formatter = React.useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        compactDisplay: "short",
        maximumFractionDigits: 1,
        notation: "compact",
        signDisplay: "exceptZero",
      }),
    [locale],
  );
  const full = format.number(value, { signDisplay: "exceptZero" });
  // Its digits roll to each new value; the full number is spoken, and shown
  // in a tooltip once the visible one is shortened (`1.2K`).
  const number = (
    <span className="inline-flex">
      <span className="sr-only">{full}</span>
      <SlidingNumber
        aria-hidden="true"
        className="font-semibold"
        formatter={formatter}
        value={value}
      />
    </span>
  );

  return (
    <span
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors duration-150 ease-out",
        value > 0 && [
          FEEDBACK_TONE_TEXT.success,
          "bg-success/10 dark:bg-success/20",
        ],
        value < 0 && [
          FEEDBACK_TONE_TEXT.destructive,
          "bg-destructive/10 dark:bg-destructive/20",
        ],
        value === 0 && "bg-muted text-muted-foreground",
        className,
      )}
      title={t("hint")}
    >
      {Math.abs(value) >= 1000 ? (
        <TooltipWithContent text={full}>{number}</TooltipWithContent>
      ) : (
        number
      )}
      <span className="opacity-80">{t("unit", { count: value })}</span>
    </span>
  );
};

/**
 * One item's live points from reactions, or `null` until they are known. It
 * only reads the summary and catalog a `ReactionBar` for the same target
 * loads - it never fetches them - so render that bar somewhere on the page,
 * and the value follows its live counts. For your own points display; use
 * `ReactionPoints` for the standard pill. Universal.
 *
 * @example
 * ```tsx
 * import { useReactionPoints } from "@vitnode/core/tanstack/reactions";
 *
 * const points = useReactionPoints(target);
 * ```
 */
export const useReactionPoints = (target: ContentTarget): null | number => {
  const session = useSessionQuery();
  const viewerId = session.data?.user?.id ?? null;
  // Read-only: the `ReactionBar` fetches both, after hydration. A fetch
  // started here could land before the bar hydrates and make it render
  // something the server did not.
  const summary = useQuery({
    ...reactionSummaryQueryOptions(target, viewerId),
    enabled: false,
  });
  const catalog = useQuery({
    ...reactionsCatalogQueryOptions(viewerId),
    enabled: false,
  });

  return summary.data && catalog.data
    ? reactionPoints(summary.data, catalog.data)
    : null;
};

const ReactionPointsInner = ({
  className,
  initial,
  target,
}: {
  className?: string;
  initial?: number;
  target: ContentTarget;
}) => {
  const points = useReactionPoints(target);

  if (points !== null) {
    return <PointsBadge className={className} value={points} />;
  }
  if (initial !== undefined) {
    return <PointsBadge className={className} value={initial} />;
  }

  return <Skeleton className={cn("h-7 w-20 rounded-full", className)} />;
};

/**
 * One item's points from reactions as a tinted pill, such as "+12 points":
 * green above zero, red below, gray at zero, the sign always written. Render
 * it next to the item's `ReactionBar`: it reads the summary and catalog the
 * bar loads (it never fetches them itself) and follows the bar's live counts,
 * its digits rolling to each new value (a jump under reduced motion).
 * Until they load it shows `initial` - a number the server ranked by - or a
 * placeholder of the same size. Loads its own messages.
 *
 * @example
 * ```tsx
 * import { ReactionBar, ReactionPoints } from "@vitnode/core/tanstack/reactions";
 *
 * <ReactionPoints target={target} />
 * <ReactionBar target={target} />
 * ```
 */
export const ReactionPoints = (props: {
  className?: string;
  /** The server's points, shown until the bar's live data is in. */
  initial?: number;
  target: ContentTarget;
}) => (
  <React.Suspense fallback={null}>
    <RouteMessages namespaces={["core.reactions"]}>
      <ReactionPointsInner {...props} />
    </RouteMessages>
  </React.Suspense>
);
