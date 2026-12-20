import {
  MinusIcon,
  TrendDownIcon,
  TrendUpIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";

import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { ShortNumber } from "@/components/ui/short-number";
import { lineIcon } from "@/lib/line-icon";

const REPUTATION_TONE = {
  negative: {
    className: ["bg-destructive/12", FEEDBACK_TONE_TEXT.destructive],
    Icon: lineIcon(TrendDownIcon),
  },
  neutral: {
    className: ["bg-muted", "text-muted-foreground"],
    Icon: lineIcon(MinusIcon),
  },
  positive: {
    className: ["bg-success/12", FEEDBACK_TONE_TEXT.success],
    Icon: lineIcon(TrendUpIcon),
  },
} as const;

/**
 * A member's reputation as a green / red / gray chip with a trend icon,
 * signed so color is never the only signal. Used by the profile card and the
 * user preview card.
 */
export const ReputationChip = ({ value }: { value: number }) => {
  const tone =
    REPUTATION_TONE[
      value > 0 ? "positive" : value < 0 ? "negative" : "neutral"
    ];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5",
        tone.className,
      )}
    >
      <tone.Icon
        aria-hidden="true"
        className="size-4 shrink-0"
        weight="duotone"
      />
      <ShortNumber
        formatOptions={{ signDisplay: "exceptZero" }}
        value={value}
      />
    </span>
  );
};
