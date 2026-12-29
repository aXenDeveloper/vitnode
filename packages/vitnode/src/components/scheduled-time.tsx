import type React from "react";

import { useSyncExternalStore } from "react";
import { useFormatter } from "use-intl";

const subscribe = () => () => {};

const browserTimeZone = (): null | string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return null;
  }
};

/**
 * A scheduled instant as its author picked it: weekday, date and time in
 * `timeZone`, with the zone and its offset at that date ("Sunday, 28 March
 * 2027 at 09:00 CEST (Europe/Warsaw)"). When the viewer's browser is in another
 * zone, the same instant follows in theirs, so nobody has to convert.
 *
 * Renders a `<time>` with the exact ISO instant. The viewer's zone is only
 * known in the browser, so the "your time" part appears after hydration.
 */
export const ScheduledTime = ({
  className,
  date,
  timeZone,
  viewerTime,
}: {
  className?: string;
  /** A `Date` or an ISO string from the API. */
  date: Date | string;
  /** The IANA zone to show it in; `null` shows the viewer's own. */
  timeZone: null | string;
  /**
   * Labels the viewer's own time, shown only when their zone differs - e.g.
   * `time => t("your_time", { time })`. Omit it to show the zone's time only.
   */
  viewerTime?: (time: string) => React.ReactNode;
}) => {
  const format = useFormatter();
  const instant = typeof date === "string" ? new Date(date) : date;
  const viewerZone = useSyncExternalStore(
    subscribe,
    browserTimeZone,
    () => null,
  );
  const zone = timeZone ?? viewerZone ?? "UTC";
  const text = format.dateTime(instant, {
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    month: "long",
    timeZone: zone,
    timeZoneName: "short",
    weekday: "long",
    year: "numeric",
  });
  const local =
    viewerTime && viewerZone && viewerZone !== zone
      ? format.dateTime(instant, {
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          month: "short",
          timeZone: viewerZone,
          timeZoneName: "short",
        })
      : null;

  return (
    <span className={className}>
      <time
        dateTime={instant.toISOString()}
        suppressHydrationWarning
        title={zone}
      >
        {text}
      </time>
      {timeZone ? (
        <span className="text-muted-foreground"> ({timeZone})</span>
      ) : null}
      {local ? (
        <span className="text-muted-foreground" suppressHydrationWarning>
          {" "}
          · {viewerTime?.(local)}
        </span>
      ) : null}
    </span>
  );
};
