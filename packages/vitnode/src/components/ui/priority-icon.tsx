import { cn } from "cn";

import { FEEDBACK_TONE_TEXT } from "./feedback-tone";

/**
 * Shows one, two or three bars for priorities below, at or above zero.
 * Pass a localized label when the numeric priority is not shown alongside.
 * @example
 * <PriorityIcon priority={job.priority} label={priorityLabel} />
 */
export const PriorityIcon = ({
  className,
  label,
  priority,
}: {
  /** Overrides the default size or tone. */
  className?: string;
  /** Accessible name including the priority. Omit for a decorative icon. */
  label?: string;
  /** Signed queue priority. Higher numbers run first, zero is the default. */
  priority: number;
}) => {
  const level = priority > 0 ? "high" : priority < 0 ? "low" : "normal";

  return (
    <svg
      aria-hidden={label ? undefined : true}
      aria-label={label}
      className={cn(
        "size-4 shrink-0",
        level === "high" ? FEEDBACK_TONE_TEXT.info : "text-muted-foreground",
        className,
      )}
      data-priority={level}
      data-slot="priority-icon"
      fill="currentColor"
      focusable="false"
      role={label ? "img" : undefined}
      viewBox="0 0 16 16"
    >
      {label && <title>{label}</title>}
      <rect height="5" rx="1" width="3.5" x="1" y="10" />
      <rect
        height="9"
        opacity={level === "low" ? 0.25 : 1}
        rx="1"
        width="3.5"
        x="6.25"
        y="6"
      />
      <rect
        height="13"
        opacity={level === "high" ? 1 : 0.25}
        rx="1"
        width="3.5"
        x="11.5"
        y="2"
      />
    </svg>
  );
};
