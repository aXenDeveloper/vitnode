import type { ContentTarget } from "@vitnode/api/content/target";

import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { ArrowBigDownIcon, ArrowBigUpIcon } from "lucide-react";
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

/**
 * Points as a vote: an up-arrow and the number, a down-arrow below zero. The
 * arrow carries the sign, so the number is shown without one; the full signed
 * value and its unit are spoken.
 */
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
      }),
    [locale],
  );
  const full = format.number(value, { signDisplay: "exceptZero" });
  const Arrow = value < 0 ? ArrowBigDownIcon : ArrowBigUpIcon;
  // Its digits roll to each new value; the full number is spoken, and shown
  // in a tooltip once the visible one is shortened (`1.2K`).
  const number = (
    <span className="inline-flex">
      <span className="sr-only">
        {full} {t("unit", { count: value })}
      </span>
      <SlidingNumber
        aria-hidden="true"
        formatter={formatter}
        value={Math.abs(value)}
      />
    </span>
  );

  return (
    <span
      className={cn(
        // No outline: beside the reaction buttons it must not read as one of them.
        "inline-flex h-7 shrink-0 items-center gap-1 text-sm font-medium tabular-nums",
        className,
      )}
      title={t("hint")}
    >
      <Arrow
        aria-hidden="true"
        className={cn(
          "size-4 shrink-0 transition-colors duration-150 ease-out",
          value > 0 && ["fill-current", FEEDBACK_TONE_TEXT.success],
          value < 0 && ["fill-current", FEEDBACK_TONE_TEXT.destructive],
          value === 0 && "text-muted-foreground",
        )}
      />
      {Math.abs(value) >= 1000 ? (
        <TooltipWithContent text={full}>{number}</TooltipWithContent>
      ) : (
        number
      )}
    </span>
  );
};

/**
 * One item's live points from reactions, or `null` until they are known. It
 * only reads the summary and catalog a `ReactionBar` for the same target
 * loads - it never fetches them - so render that bar somewhere on the page,
 * and the value follows its live counts. Warm them with `queryReactions` in
 * the route's loader to have the points on the server too. For your own points display; use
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
  const viewerId = session.isPending ? null : (session.data?.user?.id ?? null);
  // Read-only: the `ReactionBar` fetches both. A fetch started here could
  // land before the bar hydrates and make it render something the server did
  // not. The guest view - what a loader warms for a shared page - stands in
  // until the viewer's own is in: the counts, and so the points, are the same.
  const summary = useQuery({
    ...reactionSummaryQueryOptions(target, viewerId),
    enabled: false,
  });
  const guestSummary = useQuery({
    ...reactionSummaryQueryOptions(target, null),
    enabled: false,
  });
  const catalog = useQuery({
    ...reactionsCatalogQueryOptions(viewerId),
    enabled: false,
  });
  const guestCatalog = useQuery({
    ...reactionsCatalogQueryOptions(null),
    enabled: false,
  });
  const counts = summary.data ?? guestSummary.data;
  const items = catalog.data ?? guestCatalog.data;

  return counts && items ? reactionPoints(counts, items) : null;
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

  return <Skeleton className={cn("h-7 w-10 rounded-md", className)} />;
};

/**
 * One item's points from reactions as a vote: an up-arrow and "12", no outline,
 * filled green above zero, a red down-arrow below, a gray outline arrow at
 * zero - the arrow carries the sign, so color is never the only signal. Render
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
