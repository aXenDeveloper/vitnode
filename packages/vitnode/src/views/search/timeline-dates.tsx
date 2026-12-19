import { CaretDownIcon, CheckIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslations } from "use-intl";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SlidingNumber } from "@/components/ui/sliding-number";

import type { TimelineDay } from "./search-timeline";

const subscribe = (update: () => void) => {
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  return () => {
    window.removeEventListener("scroll", update);
    window.removeEventListener("resize", update);
  };
};

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Keep the destination highlighted while crossing intermediate days. Re-read
 * its position each frame as virtual rows replace estimates with measured heights. */
const useDayJump = (
  inset: number,
  list: React.RefObject<HTMLOListElement | null>,
  offset: (index: number) => number | undefined,
) => {
  const running = useRef<AbortController | null>(null);
  const [target, setTarget] = useState<null | number>(null);
  useEffect(() => () => running.current?.abort(), []);
  const jump = (index: number, keyboard: boolean) => {
    running.current?.abort();
    const start = window.scrollY;
    const destination = offset(index);
    if (destination === undefined) return;
    const controller = new AbortController();
    running.current = controller;
    const { signal } = controller;
    const stop = () => controller.abort();
    const distance = Math.abs(destination - inset - start);
    const duration =
      keyboard || reducedMotion() ? 0 : Math.min(480, 240 + distance * 0.05);
    const started = performance.now();
    setTarget(index);
    // Capture future input so the key that chose a menu item cannot cancel its own jump.
    for (const event of ["pointerdown", "wheel", "touchstart", "keydown"]) {
      window.addEventListener(event, stop, {
        capture: true,
        passive: true,
        signal,
      });
    }
    let frame = 0;
    let settling = false;
    signal.addEventListener("abort", () => {
      cancelAnimationFrame(frame);
      setTarget(null);
      running.current = null;
    });
    const tick = (now: number) => {
      const current = offset(index);
      if (current === undefined) return stop();
      const t = duration
        ? Math.min(1, Math.max(0, now - started) / duration)
        : 1;
      const end = Math.max(0, current - inset);
      // Check on the next frame, after the virtualizer measures the destination.
      if (
        settling &&
        (Math.abs(window.scrollY - end) < 1 || now - started > duration + 120)
      ) {
        list.current
          ?.querySelector<HTMLButtonElement>(
            `[data-index="${index}"] h2 button`,
          )
          ?.focus({ preventScroll: true });
        return stop();
      }
      settling = t === 1;
      window.scrollTo({
        top: start + (end - start) * (1 - (1 - t) ** 3),
        behavior: "instant",
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };
  return { target, jump };
};

/** Track one day per scroll position, accounting for the host's sticky headers. */
export const useTimelineNavigation = ({
  list,
  offset,
  visible,
}: {
  list: React.RefObject<HTMLOListElement | null>;
  offset: (index: number) => number | undefined;
  visible: (top: number) => number;
}) => {
  const [inset, setInset] = useState(64);
  useLayoutEffect(() => {
    const measure = () => {
      const header = list.current?.querySelector("h2");
      if (header) setInset(parseFloat(getComputedStyle(header).top));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [list]);
  const { jump, target } = useDayJump(inset, list, offset);
  const current = useSyncExternalStore(
    subscribe,
    () => visible(window.scrollY + inset + 8),
    () => 0,
  );
  return { active: target ?? current, jump };
};

type Jump = ReturnType<typeof useTimelineNavigation>["jump"];

const DateOptions = ({
  days,
  index,
  jump,
}: {
  days: TimelineDay[];
  index: number;
  jump: Jump;
}) => (
  <>
    {days.map((day, i) => (
      <DropdownMenuItem
        aria-current={index === i ? "date" : undefined}
        className="min-h-11 rounded-lg px-3"
        key={day.key}
        onClick={event => jump(i, event.detail === 0)}
      >
        <CheckIcon
          aria-hidden
          className={cn("text-primary size-4", i !== index && "invisible")}
          weight="duotone"
        />
        <span className="font-medium">{day.weekday}</span>
        <span className="text-muted-foreground ms-auto tabular-nums">
          {day.label}
        </span>
      </DropdownMenuItem>
    ))}
  </>
);

/** The date and event icons share one rail. A chronological heading opens the day list. */
export const TimelineHeading = ({
  active,
  days,
  index,
  jump,
}: {
  active: boolean;
  days: TimelineDay[];
  index: number;
  jump?: Jump;
}) => {
  const t = useTranslations("core.search");
  const day = days[index];
  const label = (
    <time
      className="flex min-w-0 flex-wrap items-baseline gap-x-2"
      dateTime={day.key}
    >
      <span className="text-base font-semibold tracking-tight">
        {day.weekday}
      </span>
      <span className="text-muted-foreground text-sm font-normal">
        {day.label}
      </span>
    </time>
  );
  return (
    <h2 className="bg-background text-foreground sticky top-[var(--timeline-top,3.5rem)] z-15 flex min-h-12 items-stretch gap-2.5 text-pretty sm:top-[var(--timeline-top,4rem)] @2xl:gap-4">
      <span
        aria-hidden
        className="flex w-10 shrink-0 flex-col items-center @2xl:w-12"
      >
        <span
          className={cn("bg-border w-px grow", index === 0 && "invisible")}
        />
        <span className="grid size-5 place-items-center">
          <span
            className={cn(
              "size-2.5 rounded-full ring-1 motion-safe:transition-[background-color,box-shadow,scale] motion-safe:duration-200 motion-safe:ease-out",
              active
                ? "bg-primary text-primary-foreground ring-primary/15 ring-4"
                : "bg-background text-foreground ring-muted-foreground/60 scale-80",
            )}
          />
        </span>
        <span className="bg-border w-px grow" />
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-3">
        {jump ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-current={active ? "date" : undefined}
              aria-label={
                t("discover.jump") + ", " + day.weekday + " · " + day.label
              }
              className="group focus-visible:outline-ring flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-lg text-start outline-offset-2 motion-safe:transition-transform motion-safe:duration-150 motion-safe:active:scale-98"
            >
              {label}
              <CaretDownIcon
                aria-hidden
                className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 group-aria-expanded:rotate-180 motion-safe:transition-transform motion-safe:duration-150"
                weight="duotone"
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="max-h-[min(22rem,var(--available-height))] w-72 max-w-[calc(100vw-2rem)] rounded-xl">
              <DateOptions days={days} index={index} jump={jump} />
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          label
        )}
        <span aria-hidden className="bg-border h-px min-w-2 grow" />
        <span
          aria-label={t("timeline.items", { count: day.size })}
          className="text-muted-foreground pe-2 text-sm font-medium tabular-nums"
        >
          <SlidingNumber value={day.size} />
        </span>
      </span>
    </h2>
  );
};
