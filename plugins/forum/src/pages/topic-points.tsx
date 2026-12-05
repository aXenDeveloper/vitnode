import { FEEDBACK_TONE_TEXT } from "@vitnode/core/components/ui/feedback-tone";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { contentTarget } from "@vitnode/core/content";
import { useReactionPoints } from "@vitnode/core/tanstack/reactions";
import { cn } from "cn";
import React from "react";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import { topicContentType } from "@/content/topic";
import { manifest } from "@/manifest.gen";

const SIZES = {
  // The topic page's header, next to a 2xl-4xl title.
  lg: {
    label: "mt-1.5",
    number: "text-2xl sm:text-3xl md:text-4xl",
    root: "min-w-16 pt-1",
    skeleton: "h-6 w-10 sm:h-8 sm:w-12 md:h-9 md:w-14",
  },
  // A feed card's header, level with the forum icon.
  sm: {
    label: "mt-1",
    number: "text-xl",
    root: "min-w-12",
    skeleton: "h-5 w-8",
  },
} as const;

/**
 * A topic's points from reactions as a big number over a "points" label,
 * colored like the points pill - green above zero, red below, muted at zero,
 * the sign always written. It follows the `ReactionBar` rendered for the same
 * topic, rolling its digits whenever the live count changes; until that bar's
 * data is in it shows `initial`, or a placeholder of the same size.
 */
export const TopicPoints = ({
  initial,
  size = "lg",
  topicId,
}: {
  /** The server's points, shown until the bar's live data is in. */
  initial?: number;
  size?: keyof typeof SIZES;
  topicId: number;
}) => {
  const t = useTranslations("core.reactions.points");
  const format = useFormatter();
  const locale = useLocale();
  const live = useReactionPoints(
    contentTarget(manifest.id, topicContentType, topicId),
  );
  const points = live ?? initial ?? null;
  const formatter = React.useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        notation: "compact",
        signDisplay: "exceptZero",
      }),
    [locale],
  );
  const sizes = SIZES[size];

  return (
    <div
      className={cn("flex shrink-0 flex-col items-center", sizes.root)}
      title={t("hint")}
    >
      {points === null ? (
        <Skeleton className={cn("rounded-md", sizes.skeleton)} />
      ) : (
        <>
          <span className="sr-only">
            {format.number(points)} {t("unit", { count: points })}
          </span>
          <SlidingNumber
            aria-hidden="true"
            className={cn(
              "leading-none font-semibold tracking-tight transition-colors duration-150 ease-out",
              sizes.number,
              points > 0 && FEEDBACK_TONE_TEXT.success,
              points < 0 && FEEDBACK_TONE_TEXT.destructive,
              points === 0 && "text-muted-foreground",
            )}
            formatter={formatter}
            value={points}
          />
        </>
      )}
      <span
        aria-hidden="true"
        className={cn(
          "text-muted-foreground text-xs font-medium tracking-wider uppercase",
          sizes.label,
        )}
      >
        {t("unit", { count: points ?? 0 })}
      </span>
    </div>
  );
};
