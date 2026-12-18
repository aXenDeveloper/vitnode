import { FEEDBACK_TONE_TEXT } from "@vitnode/core/components/ui/feedback-tone";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { contentTarget } from "@vitnode/core/content";
import { ArrowFatDownIcon } from "@vitnode/core/icons/arrow-fat-down";
import { ArrowFatUpIcon } from "@vitnode/core/icons/arrow-fat-up";
import { useReactionPoints } from "@vitnode/core/tanstack/reactions";
import { cn } from "cn";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import { topicRef } from "@/content/refs";
import { manifest } from "@/manifest.gen";

// Keep the default compact precision, even for locales whose grouping differs.
let compact: undefined | { formatter: Intl.NumberFormat; locale: string };
const topicFormatter = (locale: string) => {
  if (compact?.locale !== locale) {
    compact = {
      locale,
      formatter: new Intl.NumberFormat(locale, { notation: "compact" }),
    };
  }
  return compact.formatter;
};

const LAYOUTS = {
  // A feed card's header: a small bordered column, the arrow over the number.
  column: {
    icon: "size-4",
    root: "min-w-10 flex-col gap-0.5 rounded-lg border px-2 py-1.5 text-sm font-semibold",
    skeleton: "h-12 w-10 rounded-lg",
  },
  // The topic rail's Points tile: the arrow beside the number.
  inline: {
    icon: "size-5",
    root: "gap-1.5",
    skeleton: "my-0.5 h-6 w-12",
  },
} as const;

/**
 * A topic's points from reactions as a vote: a filled green up-arrow and the
 * number, a red down-arrow below zero, a gray outline arrow at zero - the
 * arrow carries the sign, so the number has none and color is never the only
 * signal. It follows the `ReactionBar` rendered for the same topic - the
 * column rolls its digits to each live count - and until that bar's data is
 * in it shows `initial`, or a placeholder of the same size.
 */
export const TopicPoints = ({
  initial,
  layout,
  topicId,
}: {
  /** The server's points, shown until the bar's live data is in. */
  initial?: number;
  layout: keyof typeof LAYOUTS;
  topicId: number;
}) => {
  const t = useTranslations("core.reactions.points");
  const format = useFormatter();
  const locale = useLocale();
  const live = useReactionPoints(contentTarget(manifest.id, topicRef, topicId));
  const points = live ?? initial ?? null;
  const styles = LAYOUTS[layout];
  if (points === null) return <Skeleton className={styles.skeleton} />;
  const formatter = topicFormatter(locale);
  const Arrow = points < 0 ? ArrowFatDownIcon : ArrowFatUpIcon;

  return (
    <span
      className={cn("flex shrink-0 items-center tabular-nums", styles.root)}
      title={t("hint")}
    >
      <Arrow
        aria-hidden="true"
        className={cn(
          "shrink-0 transition-colors duration-150 ease-out",
          styles.icon,
          points > 0 && FEEDBACK_TONE_TEXT.success,
          points < 0 && FEEDBACK_TONE_TEXT.destructive,
          points === 0 && "text-muted-foreground",
        )}
      />
      <span className="sr-only">
        {format.number(points, { signDisplay: "exceptZero" })}{" "}
        {t("unit", { count: points })}
      </span>
      {layout === "inline" ? (
        // Beside Replies and Views in the rail: the same plain digits, which
        // the rolling ones (each a fixed 1ch) would not match.
        <span aria-hidden="true">{formatter.format(Math.abs(points))}</span>
      ) : (
        <SlidingNumber
          aria-hidden="true"
          formatter={formatter}
          value={Math.abs(points)}
        />
      )}
    </span>
  );
};
