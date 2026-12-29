import { WarningCircleIcon } from "@phosphor-icons/react/ssr";
import { useId, useMemo } from "react";
import { useLocale } from "use-intl";

import { Card, CardContent, CardHeader, CardIcon, CardTitle } from "./card";
import { SlidingNumber } from "./sliding-number";

/** Inputs for a ranking of failure sources in one snapshot. */
export interface MostErroredProps {
  /** One source name per error, repeated for each occurrence. */
  sources: readonly string[];
  /** Localized heading identifying the scope of the counts. */
  title: string;
  /** Maximum rows to show. Defaults to five. */
  limit?: number;
}

/**
 * Rank sources by error count, keeping their first appearance order for ties.
 * Shares include all supplied errors, even those below the cutoff.
 * Renders nothing when there are no errors.
 *
 * @example
 * <MostErrored sources={["Mail", "Search", "Mail"]} title="Errors by job today" />
 */
export const MostErrored = ({
  sources,
  title,
  limit = 5,
}: MostErroredProps) => {
  const titleId = useId();
  const locale = useLocale();
  const share = useMemo(
    () => new Intl.NumberFormat(locale, { style: "percent" }),
    [locale],
  );
  const counts = new Map<string, number>();
  for (const source of sources) {
    counts.set(source, (counts.get(source) ?? 0) + 1);
  }
  const ranked = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, Math.max(0, limit));
  if (!ranked.length) return null;

  return (
    <Card
      aria-labelledby={titleId}
      render={<section />}
      size="sm"
      variant="secondary"
    >
      <CardHeader>
        <CardIcon className="text-destructive">
          <WarningCircleIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle id={titleId} render={<h3 />}>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="@container flex flex-col gap-3" data-slot="most-errored">
          {ranked.map(([source, count]) => (
            <li
              className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 @md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto_auto]"
              key={source}
            >
              <bdi className="font-medium wrap-anywhere">{source}</bdi>
              <span
                aria-hidden
                className="bg-muted col-span-full row-start-2 h-1.5 overflow-hidden rounded-full @md:col-span-1 @md:col-start-2 @md:row-start-1"
              >
                <span
                  className="bg-destructive block h-full origin-left rounded-full transition-transform duration-200 motion-reduce:transition-none rtl:origin-right"
                  style={{ transform: `scaleX(${count / sources.length})` }}
                />
              </span>
              <SlidingNumber
                className="min-w-8 justify-end font-semibold"
                value={count}
              />
              <SlidingNumber
                className="text-muted-foreground min-w-12 justify-end"
                formatter={share}
                value={count / sources.length}
              />
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
};
