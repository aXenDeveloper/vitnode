import type { FilterAction } from "@vitnode/api/lib/moderation/spam/const";

import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { ClockIcon } from "@/icons/clock";
import { EyeSlashIcon } from "@/icons/eye-slash";
import { ProhibitIcon } from "@/icons/prohibit";

/** How each filter action looks everywhere on the Word filter screen. */
export const ACTION_ICON = {
  replace: EyeSlashIcon,
  moderate: ClockIcon,
  reject: ProhibitIcon,
} satisfies Record<FilterAction, unknown>;

/** The `Badge` variant per action. */
export const ACTION_TONE = {
  replace: "secondary",
  moderate: "warning",
  reject: "destructive",
} as const satisfies Record<FilterAction, string>;

/** The text color of an action's icon or verdict. */
export const ACTION_TEXT = {
  replace: "text-muted-foreground",
  moderate: FEEDBACK_TONE_TEXT.warning,
  reject: FEEDBACK_TONE_TEXT.destructive,
} as const satisfies Record<FilterAction, string>;

/** The highlight behind a matched word in the test. */
export const ACTION_TINT = {
  replace: "bg-foreground/10",
  moderate: "bg-warn/25",
  reject: "bg-destructive/20",
} as const satisfies Record<FilterAction, string>;
