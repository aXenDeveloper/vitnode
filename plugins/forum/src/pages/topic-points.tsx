import { ArrowFatDownIcon, ArrowFatUpIcon } from "@phosphor-icons/react/ssr";
import { FEEDBACK_TONE_TEXT } from "@vitnode/core/components/ui/feedback-tone";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { contentTarget } from "@vitnode/core/content";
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
  // A feed card's header: a compact score beside its arrow.
  compact: {
    icon: "size-4",
    root: "bg-muted text-foreground min-w-10 justify-center gap-1 rounded-md px-2 py-1 text-sm font-semibold",
    skeleton: "h-7 w-10 rounded-md",
  },
  // The topic rail's Points tile: the arrow above the number.
  tile: {
    icon: "size-5",
    root: "flex-col justify-between h-full",
    skeleton: "h-11 w-6",
  },
} as const;

/**
 * A topic's points from reactions as a vote: a filled green up-arrow and the
 * number, a red down-arrow below zero, a gray outline arrow at zero - the
 * arrow carries the sign, so the number has none and color is never the only
 * signal. It follows the `ReactionBar` rendered for the same topic - the
 * score rolls its digits to each live count - and until that bar's data is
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
        weight="duotone"
      />
      <span className="sr-only">
        {format.number(points, { signDisplay: "exceptZero" })}{" "}
        {t("unit", { count: points })}
      </span>
      <SlidingNumber
        aria-hidden="true"
        formatter={formatter}
        value={Math.abs(points)}
      />
    </span>
  );
};
