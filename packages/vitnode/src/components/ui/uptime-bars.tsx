import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useFormatter } from "use-intl";

const BAR = {
  up: "h-6 bg-success",
  degraded: "h-4 bg-warn",
  down: "h-2 bg-destructive",
  unknown: "h-1 bg-muted-foreground",
} as const;

/** A single observed status, with a localized description for the history list. */
export interface UptimeSample {
  /** Unique check time in Unix milliseconds. */
  checkedAt: number;
  /** Human-readable result, including any relevant details. */
  label: string;
  /** Controls the height and color of the bar. */
  status: keyof typeof BAR;
}

/** Properties for a chronological strip of individual checks. */
export interface UptimeBarsProps {
  /** Classes applied to the disclosure. */
  className?: string;
  /** Visible name for the history, including its scope. */
  label: string;
  /** Ordered oldest first. An empty list hides the disclosure. */
  samples: readonly UptimeSample[];
}

/**
 * Displays one bar per observation. Expand the strip to read the exact
 * times and results. Spacing represents check order, not elapsed time.
 *
 * @example
 * <UptimeBars label="API checks today" samples={checks} />
 */
export function UptimeBars({ className, label, samples }: UptimeBarsProps) {
  const format = useFormatter();
  if (!samples.length) return null;

  return (
    <details
      className={cn("group/uptime min-w-0 text-sm", className)}
      data-slot="uptime-bars"
    >
      <summary className="focus-visible:ring-ring flex cursor-pointer list-none flex-wrap items-center gap-3 rounded-sm outline-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
        <span className="font-medium">{label}</span>
        <span
          aria-hidden
          className="bg-muted/50 flex h-8 min-w-16 flex-1 items-end justify-end gap-1 rounded-md p-1"
        >
          {samples.map(sample => (
            <span
              className={cn("max-w-3 flex-1 rounded-sm", BAR[sample.status])}
              data-status={sample.status}
              key={sample.checkedAt}
            />
          ))}
        </span>
        <CaretDownIcon
          aria-hidden
          className="text-muted-foreground size-4 group-open/uptime:rotate-180"
        />
      </summary>
      <ol className="mt-2 max-h-48 divide-y overflow-y-auto">
        {samples.map(sample => (
          <li
            className="flex flex-wrap items-baseline justify-between gap-x-3 py-2"
            key={sample.checkedAt}
          >
            <time
              className="text-muted-foreground tabular-nums"
              dateTime={new Date(sample.checkedAt).toISOString()}
            >
              {format.dateTime(sample.checkedAt, {
                dateStyle: "medium",
                timeStyle: "medium",
              })}
            </time>
            <span>{sample.label}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}
