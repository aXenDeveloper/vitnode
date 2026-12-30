import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import { cn } from "cn";
import React from "react";
import { useFormatter, useLocale } from "use-intl";

import { useReducedMotion } from "@/hooks/use-reduced-motion";

import { popupExitEaseClassName, popupSurfaceClassName } from "./menu-styles";
import { SlidingNumber } from "./sliding-number";
import { countFormatter } from "./sliding-number-utils";

const TONE = {
  up: "bg-muted-foreground/45",
  // `warn` is too close to `destructive` on bars this thin.
  degraded: "bg-chart-2",
  down: "bg-destructive",
  unknown: "bg-muted-foreground/20",
} as const;

const STATUSES = ["up", "degraded", "down", "unknown"] as const;

/** What a check or a day came out as. */
export type UptimeStatus = keyof typeof TONE;

/** One bar: a single check, or a whole day. */
export interface UptimeSample {
  /**
   * Unique time in Unix milliseconds. With `precision="day"`, use midnight
   * UTC of the day.
   */
  checkedAt: number;
  /** What happened, in words the viewer reads when they point at the bar. */
  label: string;
  /** Controls the color of the bar. */
  status: UptimeStatus;
}

/** One row of bars. */
export interface UptimeService {
  /** Stable identifier across updates. */
  id: string;
  /** Visible name. */
  label: string;
  /** Ordered oldest first. */
  samples: readonly UptimeSample[];
  /** Share of time it worked, from 0 to 1. Pass only a figure you measured. */
  uptime?: number;
}

export interface UptimeBarsProps {
  className?: string;
  /** Names the whole group for screen readers. */
  label: string;
  /** Whether a bar stands for a day or a moment. Defaults to `"time"`. */
  precision?: "day" | "time";
  /** Labels for the left and right end, such as "90 days ago" and "Today". */
  range?: readonly [string, string];
  /** One row each. */
  services: readonly UptimeService[];
  /**
   * Room for this many bars. Shorter histories fill it from the right, and
   * longer ones show their latest bars. Defaults to the longest history.
   */
  slots?: number;
  /** Names for the legend. Statuses you leave out aren't listed. */
  statusLabels?: Partial<Record<UptimeStatus, string>>;
}

interface ActiveBar {
  element: Element;
  /** Glide from the previous bar. Off for the keyboard and the first one. */
  glides: boolean;
  id: string;
  index: number;
}

/** Slides the strip along when checks arrive, so older bars move over. */
const useShiftIn = (samples: readonly UptimeSample[], slots: number) => {
  const ref = React.useRef<HTMLDivElement>(null);
  const shouldReduceMotion = useReducedMotion();
  const latest = samples.at(-1)?.checkedAt;
  const previous = React.useRef(latest);

  React.useLayoutEffect(() => {
    const before = previous.current;
    previous.current = latest;
    if (before === latest || shouldReduceMotion) return;
    const added = samples.filter(
      sample => before === undefined || sample.checkedAt > before,
    ).length;
    const known = samples.some(sample => sample.checkedAt === before);
    if (!added || (before !== undefined && !known)) return;

    ref.current?.animate?.(
      [
        { transform: `translateX(${(added / slots) * 100}%)` },
        { transform: "none" },
      ],
      { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [latest, samples, shouldReduceMotion, slots]);

  return ref;
};

const ServiceRow = ({
  activeIndex,
  formatDate,
  onPoint,
  precisionLabel,
  service,
  slots,
  tabStop,
}: {
  activeIndex: null | number;
  formatDate: (sample: UptimeSample) => string;
  onPoint: (
    event: React.FocusEvent | React.PointerEvent,
    index: null | number,
  ) => void;
  precisionLabel: Intl.NumberFormat;
  service: UptimeService & { samples: readonly UptimeSample[] };
  slots: number;
  tabStop: null | number;
}) => {
  const { id, label, samples, uptime } = service;
  const empty = slots - samples.length;
  const stripRef = useShiftIn(samples, slots);

  const point = (event: React.PointerEvent<HTMLDivElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const index =
      Math.floor(((event.clientX - left - 4) / (width - 8)) * slots) - empty;
    onPoint(event, index >= 0 && index < samples.length ? index : null);
  };

  return (
    <div className="flex flex-col gap-1" data-service={id} role="row">
      <div
        className="flex items-baseline justify-between gap-3"
        role="rowheader"
      >
        <span className="min-w-0 font-medium wrap-anywhere">{label}</span>
        {uptime !== undefined && (
          <SlidingNumber
            className="text-muted-foreground shrink-0"
            formatter={precisionLabel}
            // Round down, so an outage never reads as a full 100%.
            value={Math.floor(uptime * 1e4 + 1e-6) / 1e4}
          />
        )}
      </div>
      {/* Room for the ring on the outer bars, which the clipping would cut. */}
      <div
        className="-mx-1 touch-pan-y overflow-x-clip px-1 py-1 pointer-coarse:-my-1 pointer-coarse:py-2"
        dir="ltr"
        onPointerDown={point}
        onPointerLeave={event => {
          if (event.pointerType !== "touch") onPoint(event, null);
        }}
        onPointerMove={point}
        role="presentation"
      >
        <div
          className="flex h-6 gap-px @sm:gap-0.5 pointer-coarse:h-7"
          ref={stripRef}
          role="presentation"
        >
          {Array.from({ length: Math.max(empty, 0) }, (_, index) => (
            <span
              aria-hidden
              className="bg-muted min-w-0 flex-1 rounded-[2px]"
              key={index - empty}
            />
          ))}
          {samples.map((sample, index) => (
            <span
              // Server and browser ICU builds can word the same date differently.
              aria-label={`${label}, ${formatDate(sample)}, ${sample.label}`}
              className={cn(
                "outline-foreground ease-fluid min-w-0 flex-1 rounded-[2px] outline-offset-1 transition-colors duration-300 forced-color-adjust-none data-active:outline-2 motion-reduce:transition-none",
                TONE[sample.status],
              )}
              data-active={index === activeIndex ? "" : undefined}
              data-index={index}
              data-status={sample.status}
              key={sample.checkedAt}
              onBlur={event => onPoint(event, null)}
              onFocus={event => onPoint(event, index)}
              role="gridcell"
              suppressHydrationWarning
              tabIndex={index === tabStop ? 0 : -1}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

/**
 * Rows of equal bars, one per check or day: calm gray while things work,
 * amber and red for trouble. Point at a bar, or move through them with the
 * arrow keys, to read when it was and what happened. Spacing shows order, not
 * elapsed time. Fills its container: put it in a card.
 *
 * @example
 * <UptimeBars
 *   label="Service checks"
 *   services={[{ id: "api", label: "API", samples: checks }]}
 * />
 */
export const UptimeBars = ({
  className,
  label,
  precision = "time",
  range,
  services,
  slots: slotsProp,
  statusLabels,
}: UptimeBarsProps) => {
  const format = useFormatter();
  const uptimeFormatter = countFormatter(useLocale(), false, {
    minimumFractionDigits: 2,
    style: "percent",
  });
  const rootRef = React.useRef<HTMLDivElement>(null);
  // Kept after closing, so the card keeps its text while it fades out.
  const [active, setActive] = React.useState<ActiveBar | null>(null);
  const [isOpen, setIsOpen] = React.useState(false);
  const [tabStop, setTabStop] = React.useState<null | {
    id: string;
    time: number;
  }>(null);
  const slots =
    slotsProp ?? Math.max(1, ...services.map(({ samples }) => samples.length));
  const rows = services.map(service => ({
    ...service,
    samples: service.samples.slice(-slots),
  }));

  React.useEffect(() => {
    if (!isOpen) return;
    const close = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        rootRef.current?.contains(event.target)
      )
        return;
      setIsOpen(false);
    };
    document.addEventListener("pointerdown", close);

    return () => document.removeEventListener("pointerdown", close);
  }, [isOpen]);

  if (!rows.some(({ samples }) => samples.length)) return null;

  const formatDate = ({ checkedAt }: UptimeSample) =>
    format
      .dateTime(
        checkedAt,
        precision === "day"
          ? {
              day: "numeric",
              month: "short",
              timeZone: "UTC",
              weekday: "short",
              year: "numeric",
            }
          : { dateStyle: "medium", timeStyle: "medium" },
      )
      .replace(/[\u202f\u00a0]/g, " ");

  const activeRow = rows.find(({ id }) => id === active?.id);
  const activeSample = activeRow?.samples.at(active?.index ?? 0);
  // The kept tab stop can scroll out of the history: fall back to the latest.
  const stopRow =
    rows.find(
      ({ id, samples }) =>
        id === tabStop?.id &&
        samples.some(({ checkedAt }) => checkedAt === tabStop.time),
    ) ?? rows.find(({ samples }) => samples.length);
  const keptIndex =
    stopRow?.samples.findIndex(
      ({ checkedAt }) => checkedAt === tabStop?.time,
    ) ?? -1;

  const move = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      setIsOpen(false);

      return;
    }
    const cell =
      event.target instanceof HTMLElement
        ? event.target.closest<HTMLElement>('[role="gridcell"]')
        : null;
    const row = rows.findIndex(
      ({ id }) =>
        id === cell?.closest<HTMLElement>("[data-service]")?.dataset.service,
    );
    if (!cell || row < 0) return;
    const index = Number(cell.dataset.index);
    const last = rows[row].samples.length - 1;
    const stride = event.shiftKey ? 7 : 1;
    const target = {
      ArrowDown: [row + 1, index],
      ArrowLeft: [row, Math.max(index - stride, 0)],
      ArrowRight: [row, Math.min(index + stride, last)],
      ArrowUp: [row - 1, index],
      End: [row, last],
      Home: [row, 0],
    }[event.key];
    if (!target) return;
    event.preventDefault();
    const next = rows.at(target[0]);
    if (!next || target[0] < 0) return;
    // Rows line up on the right, at the latest bar.
    const nextIndex =
      target[0] === row
        ? target[1]
        : Math.max(target[1] + next.samples.length - 1 - last, 0);
    rootRef.current
      ?.querySelectorAll('[role="row"]')
      [target[0]]?.querySelector<HTMLElement>(`[data-index="${nextIndex}"]`)
      ?.focus();
  };

  return (
    <div
      className={cn("@container min-w-0 text-sm", className)}
      data-slot="uptime-bars"
      ref={rootRef}
    >
      <div
        aria-label={label}
        className="flex flex-col gap-3"
        onKeyDown={move}
        role="grid"
      >
        {rows.map(service => (
          <ServiceRow
            activeIndex={
              isOpen && active?.id === service.id ? active.index : null
            }
            formatDate={formatDate}
            key={service.id}
            onPoint={(event, index) => {
              if (index === null) {
                setIsOpen(false);

                return;
              }
              const isKeyboard = event.type === "focus";
              if (isKeyboard && !event.currentTarget.matches(":focus-visible"))
                return;
              if (
                isOpen &&
                !isKeyboard &&
                active?.id === service.id &&
                active.index === index
              )
                return;
              const element = isKeyboard
                ? event.currentTarget
                : event.currentTarget.querySelector(`[data-index="${index}"]`);
              if (!element) return;
              setTabStop({
                id: service.id,
                time: service.samples[index].checkedAt,
              });
              setIsOpen(true);
              setActive({
                element,
                glides: isOpen && !isKeyboard,
                id: service.id,
                index,
              });
            }}
            precisionLabel={uptimeFormatter}
            service={service}
            slots={slots}
            tabStop={
              service.id !== stopRow?.id
                ? null
                : keptIndex < 0
                  ? service.samples.length - 1
                  : keptIndex
            }
          />
        ))}
      </div>

      {(range ?? statusLabels) && (
        <div className="text-muted-foreground mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
          {range && <span>{range[0]}</span>}
          {statusLabels && (
            <ul className="flex flex-wrap gap-x-3 gap-y-1 @max-sm:order-last @max-sm:w-full @max-sm:justify-center">
              {STATUSES.filter(status => statusLabels[status]).map(status => (
                <li className="flex items-center gap-1.5" key={status}>
                  <span
                    aria-hidden
                    className={cn(
                      "h-2.5 w-1.25 rounded-[2px] forced-color-adjust-none",
                      TONE[status],
                    )}
                  />
                  {statusLabels[status]}
                </li>
              ))}
            </ul>
          )}
          {range && <span>{range[1]}</span>}
        </div>
      )}

      <TooltipPrimitive.Root
        // The bars open and close it. Only Escape comes from the tooltip.
        onOpenChange={(open, { reason }) => {
          if (!open && reason === "escape-key") setIsOpen(false);
        }}
        open={isOpen}
      >
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Positioner
            anchor={active?.element}
            className={cn(
              "pointer-events-none isolate z-50",
              active?.glides &&
                "ease-fluid transition-[top,left,right,bottom,transform] duration-(--motion-tooltip-glide) motion-reduce:transition-none",
            )}
            side="top"
            sideOffset={8}
          >
            <TooltipPrimitive.Popup
              className={cn(
                popupSurfaceClassName,
                "ease-fluid flex w-56 origin-(--transform-origin) flex-col gap-1 rounded-lg px-3 py-2 text-xs transition-[opacity,scale] duration-(--motion-tooltip-enter) data-ending-style:scale-98 data-ending-style:opacity-0 data-ending-style:duration-(--motion-tooltip-exit) data-starting-style:scale-98 data-starting-style:opacity-0 motion-reduce:transition-none",
                popupExitEaseClassName,
              )}
              data-slot="uptime-bars-details"
            >
              {activeRow && activeSample && (
                <>
                  <span className="text-muted-foreground tabular-nums">
                    {rows.length > 1 ? `${activeRow.label} · ` : ""}
                    {formatDate(activeSample)}
                  </span>
                  <span className="flex items-baseline gap-2 text-sm font-medium">
                    <span
                      aria-hidden
                      className={cn(
                        "h-2.5 w-1.25 shrink-0 rounded-[2px]",
                        TONE[activeSample.status],
                      )}
                    />
                    {activeSample.label}
                  </span>
                </>
              )}
            </TooltipPrimitive.Popup>
          </TooltipPrimitive.Positioner>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </div>
  );
};
