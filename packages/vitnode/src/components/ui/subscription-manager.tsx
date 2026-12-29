import type { ReactNode } from "react";

import { CalendarBlankIcon, SealCheckIcon } from "@phosphor-icons/react/ssr";

import { Badge } from "./badge";
import { Empty, EmptyHeader, EmptyMedia } from "./empty";
import { Progress } from "./progress";

/** A subscription as presented to the signed-in member. */
export interface SubscriptionItem {
  /** Stable grant or subscription ID. */
  id: number | string;
  /** Plan or formatted role name. */
  name: ReactNode;
  /** Short source or status label. */
  badge?: string;
  /** Localized expiry, renewal or open-ended text. */
  schedule: string;
  /** Period start, as an instant or ISO timestamp. */
  startsAt: Date | string;
  /** End of this period, or null for open-ended access. */
  endsAt: Date | null | string;
  /** What happens when this period ends. */
  outcome?: ReactNode;
  /** Controls provided by the host, including any required confirmation. */
  actions?: ReactNode;
}

/**
 * Lists access periods and the actions available to the member.
 * Pass the same clock used to format relative dates.
 * @example
 * <SubscriptionManager items={plans} now={now} empty="No subscriptions" />
 */
export const SubscriptionManager = ({
  empty,
  items,
  now,
}: {
  /** Message or content shown when there are no subscriptions. */
  empty: ReactNode;
  /** Subscriptions in display order. */
  items: readonly SubscriptionItem[];
  /** Reference time for elapsed progress. */
  now: Date;
}) => {
  if (!items.length) {
    return (
      <Empty data-slot="subscription-manager">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SealCheckIcon aria-hidden weight="duotone" />
          </EmptyMedia>
          <div className="text-muted-foreground leading-relaxed text-pretty">
            {empty}
          </div>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <ul className="@container divide-y" data-slot="subscription-manager">
      {items.map(item => {
        const start = new Date(item.startsAt).getTime();
        const end = item.endsAt === null ? null : new Date(item.endsAt);
        const duration = end ? end.getTime() - start : 0;
        const elapsed = now.getTime() - start;
        const schedule =
          end && Number.isFinite(end.getTime()) ? (
            <time dateTime={end.toISOString()}>{item.schedule}</time>
          ) : (
            item.schedule
          );

        return (
          <li
            className="flex flex-col gap-3 py-4 text-start text-sm leading-relaxed wrap-anywhere @md:flex-row @md:items-center"
            key={item.id}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 font-medium">{item.name}</div>
                {item.badge && <Badge variant="secondary">{item.badge}</Badge>}
              </div>
              <div className="flex items-center gap-1.5 tabular-nums">
                <CalendarBlankIcon
                  aria-hidden
                  className="text-muted-foreground size-4 shrink-0"
                  weight="duotone"
                />
                {schedule}
              </div>
              {duration > 0 && Number.isFinite(elapsed) && (
                <Progress
                  aria-label={item.schedule}
                  value={Math.round(
                    100 * Math.min(1, Math.max(0, elapsed / duration)),
                  )}
                />
              )}
              {end && item.outcome && (
                <div className="text-muted-foreground flex flex-wrap items-center gap-1">
                  {item.outcome}
                </div>
              )}
            </div>
            {item.actions && (
              <div className="flex flex-wrap items-center gap-2">
                {item.actions}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};
