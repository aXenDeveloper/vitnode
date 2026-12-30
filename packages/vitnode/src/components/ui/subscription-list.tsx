import type { ReactNode } from "react";

import {
  CalendarBlankIcon,
  IdentificationCardIcon,
} from "@phosphor-icons/react/ssr";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";

import { MotionFeatures } from "@/components/motion-features";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import {
  REVEAL_EXIT_TRANSITION,
  REVEAL_HIDDEN,
  REVEAL_SHOWN,
  REVEAL_TRANSITION,
} from "@/lib/motion";

import { Badge } from "./badge";
import { EmptyMessage } from "./empty";
import { Progress } from "./progress";

/** An access period as presented to the signed-in member. */
export interface SubscriptionItem {
  /** Controls provided by the host, including any required confirmation. */
  actions?: ReactNode;
  /** Short source or status label. */
  badge?: string;
  /** End of this period, or null for open-ended access. */
  endsAt: Date | null | string;
  /** Stable grant or subscription ID. */
  id: number | string;
  /** Plan or formatted role name. */
  name: ReactNode;
  /** What happens when this period ends. */
  outcome?: ReactNode;
  /** Localized expiry, renewal or open-ended text. */
  schedule: string;
  /** Period start, as an instant or ISO timestamp. */
  startsAt: Date | string;
}

const SubscriptionRow = ({
  item,
  now,
}: {
  item: SubscriptionItem;
  now: Date;
}) => {
  const start = new Date(item.startsAt).getTime();
  const end = item.endsAt === null ? null : new Date(item.endsAt);
  const duration = end ? end.getTime() - start : 0;
  const elapsed = now.getTime() - start;

  return (
    <div className="flex flex-col gap-3 py-4 text-start text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 text-base font-semibold">{item.name}</div>
        {item.badge && <Badge variant="secondary">{item.badge}</Badge>}
      </div>
      {duration > 0 && Number.isFinite(elapsed) && (
        <Progress
          aria-label={item.schedule}
          value={Math.round(100 * Math.min(1, Math.max(0, elapsed / duration)))}
        />
      )}
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-x-4 gap-y-1 leading-relaxed">
        <span className="flex min-w-0 items-center gap-1.5 tabular-nums">
          <CalendarBlankIcon
            aria-hidden
            className="size-4 shrink-0"
            weight="duotone"
          />
          {end && Number.isFinite(end.getTime()) ? (
            <time dateTime={end.toISOString()}>{item.schedule}</time>
          ) : (
            item.schedule
          )}
        </span>
        {end && item.outcome && (
          <span className="flex min-w-0 flex-wrap items-center gap-1">
            {item.outcome}
          </span>
        )}
      </div>
      {item.actions && (
        <div className="flex flex-wrap items-center gap-2">{item.actions}</div>
      )}
    </div>
  );
};

/**
 * Lists access periods, how much of each has passed and what comes next. Rows
 * slide open and closed when `items` changes. Pass the same clock used to
 * format relative dates.
 * @example
 * <SubscriptionList items={memberships} now={now} empty="No temporary roles" />
 */
export const SubscriptionList = ({
  empty,
  items,
  now,
}: {
  /** Message or content shown when there are no items. */
  empty: ReactNode;
  /** Access periods in display order. */
  items: readonly SubscriptionItem[];
  /** Reference time for elapsed progress. */
  now: Date;
}) => {
  const shouldReduceMotion = useReducedMotion();

  if (!items.length) {
    return (
      <EmptyMessage
        data-slot="subscription-list"
        illustration="identity"
        icon={<IdentificationCardIcon aria-hidden weight="duotone" />}
      >
        {empty}
      </EmptyMessage>
    );
  }

  return (
    <MotionFeatures>
      <ul className="divide-y" data-slot="subscription-list">
        <AnimatePresence initial={false}>
          {items.map(item => (
            <m.li
              animate={shouldReduceMotion ? { opacity: 1 } : REVEAL_SHOWN}
              className="overflow-y-clip"
              exit={{
                ...(shouldReduceMotion ? { opacity: 0 } : REVEAL_HIDDEN),
                transition: REVEAL_EXIT_TRANSITION,
              }}
              initial={shouldReduceMotion ? { opacity: 0 } : REVEAL_HIDDEN}
              key={item.id}
              transition={REVEAL_TRANSITION}
            >
              <SubscriptionRow item={item} now={now} />
            </m.li>
          ))}
        </AnimatePresence>
      </ul>
    </MotionFeatures>
  );
};
