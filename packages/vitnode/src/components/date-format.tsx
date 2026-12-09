import { useFormatter, useNow } from "use-intl";

import { TooltipWithContent } from "./ui/tooltip";

/**
 * A date in the visitor's language: relative ("5 minutes ago", with the full
 * date in a tooltip) when it is less than a week old, the full date and time
 * otherwise. The year is left out for dates in the current year.
 */
export const DateFormat = ({
  date,
  updateInterval,
  showFullDate,
  timeOnly,
}: {
  /** A `Date` or anything `new Date()` parses, such as an ISO string from the API. */
  date: Date | string;
  /** Always shows the full date and time. */
  showFullDate?: boolean;
  /**
   * Shows only the time (full date in a tooltip) where the full date and time
   * would be shown, for lists that already group rows under a date heading.
   */
  timeOnly?: boolean;
  /**
   * How often a relative date re-renders, in ms. Defaults to every minute for
   * dates less than a day old and never otherwise.
   */
  updateInterval?: number;
}) => {
  const dateToFormat = typeof date === "string" ? new Date(date) : date;
  const format = useFormatter();
  const now = useNow({
    updateInterval:
      updateInterval ??
      // Update it every 1 minute if the date is from today, otherwise don't update
      // oxlint-disable-next-line react/purity
      (Date.now() - dateToFormat.getTime() < 86400000 ? 60000 : 0),
  });

  const fullDate = format.dateTime(dateToFormat, {
    year:
      dateToFormat.getFullYear() === now.getFullYear() ? undefined : "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  });

  // Server and browser ICU builds can word the same format differently ("Nov
  // 29 at 2:24 PM" vs "Nov 29, 2:24 PM"). A mismatch on this one node keeps
  // the server text instead of re-rendering the whole tree around it.
  const time = (text: string, className?: string) => (
    <time
      className={className}
      dateTime={dateToFormat.toISOString()}
      suppressHydrationWarning
    >
      {text}
    </time>
  );

  if (showFullDate) {
    return time(fullDate);
  }

  if (now.getTime() - dateToFormat.getTime() < 604800000) {
    return (
      <TooltipWithContent text={fullDate}>
        {time(format.relativeTime(dateToFormat, now), "tabular-nums")}
      </TooltipWithContent>
    );
  }

  if (timeOnly) {
    return (
      <TooltipWithContent text={fullDate}>
        {time(
          format.dateTime(dateToFormat, {
            hour: "numeric",
            minute: "numeric",
          }),
          "tabular-nums",
        )}
      </TooltipWithContent>
    );
  }

  return time(fullDate);
};
