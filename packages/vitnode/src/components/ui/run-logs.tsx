import {
  ArrowDownIcon,
  ListBulletsIcon,
  MagnifyingGlassIcon,
  MagnifyingGlassMinusIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

import { Button } from "./button";
import { CopyButton } from "./copy-button";
import { EmptyMessage } from "./empty";
import { FEEDBACK_TONE_TEXT } from "./feedback-tone";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "./input-group";
import { SlidingNumber } from "./sliding-number";
import { Switch } from "./switch";

const LEVELS = ["debug", "info", "warn", "error"] as const;

/** How serious a line is. */
export type RunLogLevel = (typeof LEVELS)[number];

/** One line of output. Pass only text the viewer may read, search and copy. */
export interface RunLogEntry {
  /** Optional controls for inspecting this line. */
  actions?: React.ReactNode;
  /** Stable identifier across updates. */
  id: number | string;
  level: RunLogLevel;
  /** Plain text, including any line breaks. */
  message: string;
  /** What wrote the line, such as a plugin or a step. */
  source: string;
  /** Time in the viewer's locale, or since the run started. */
  timestamp: React.ReactNode;
}

/** Text in the viewer's language. */
export interface RunLogsLabels {
  clear: string;
  empty: string;
  /** Names for the level filters. Levels you leave out get no filter. */
  levels: Partial<Record<RunLogLevel, string>>;
  /** Names the group of level filters. */
  levelsTitle: string;
  noMatches: string;
  search: string;
  /** Wraps the number of visible lines, such as "12 shown". */
  shown: (count: number) => React.ReactNode;
  title: string;
}

export interface RunLogsProps {
  className?: string;
  /** Shown in the given order. The caller owns paging and refresh. */
  entries: readonly RunLogEntry[];
  /**
   * For output that grows at the end. Gives the lines a fixed height and keeps
   * the newest in view until the reader scrolls up.
   */
  follow?: {
    /** Label of the switch. */
    label: string;
    /** Names the button that returns to the newest line. */
    newEntries: (count: number) => string;
  };
  labels: RunLogsLabels;
}

const LEVEL_TEXT: Record<RunLogLevel, string> = {
  debug: "text-muted-foreground",
  error: FEEDBACK_TONE_TEXT.destructive,
  info: "text-foreground",
  warn: FEEDBACK_TONE_TEXT.warning,
};

const LEVEL_DOT: Record<RunLogLevel, string> = {
  debug: "bg-muted-foreground/40",
  error: "bg-destructive",
  info: "bg-primary",
  warn: "bg-chart-2",
};

/** Why the visible lines changed. Typing filters them at once. */
type Change = "data" | "filter" | "search";
type Motion = "fade" | "fold" | "none";

const EASE = [0.22, 1, 0.36, 1] as const;
const HIDDEN = {
  fade: { opacity: 0, y: 4 },
  fold: { height: 0, opacity: 0 },
  none: { opacity: 1 },
} as const;
const ROW_VARIANTS = {
  enter: (motion: Motion) => HIDDEN[motion],
  leave: (motion: Motion) => ({
    ...(motion === "none" ? HIDDEN.none : HIDDEN.fold),
    transition: { duration: motion === "none" ? 0 : 0.15, ease: EASE },
  }),
  show: (motion: Motion) => ({
    height: "auto",
    opacity: 1,
    transition: { duration: motion === "none" ? 0 : 0.2, ease: EASE },
    y: 0,
  }),
};

const NEAR_END_PX = 8;

const Highlighted = ({ term, text }: { term: string; text: string }) => {
  if (!term) return text;
  const escaped = term.replace(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);

  const pattern = new RegExp(escaped, "gi");
  const parts: React.ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    parts.push(
      text.slice(end, match.index),
      <mark
        className="bg-warn-soft text-foreground -mx-0.5 rounded-xs px-0.5"
        key={match.index}
      >
        {match[0]}
      </mark>,
    );
    end = match.index + match[0].length;
  }

  return [...parts, text.slice(end)];
};

const Row = ({
  entry,
  isTabStop,
  label,
  motion,
  term,
}: {
  entry: RunLogEntry;
  isTabStop: boolean;
  label: string | undefined;
  motion: Motion;
  term: string;
}) => {
  const isPresent = useIsPresent();
  const isError = entry.level === "error";

  return (
    <m.li
      animate="show"
      className={cn(
        "hover:bg-foreground/4 col-span-full grid grid-cols-subgrid overflow-hidden rounded-sm font-mono text-xs leading-5 transition-colors duration-100",
        isError &&
          "bg-destructive/6 hover:bg-destructive/10 dark:bg-destructive/12",
      )}
      custom={motion}
      data-level={entry.level}
      exit="leave"
      inert={!isPresent}
      initial="enter"
      variants={ROW_VARIANTS}
    >
      <span className="text-muted-foreground py-1 ps-2 whitespace-nowrap tabular-nums">
        {entry.timestamp}
      </span>
      <span
        className={cn(
          "py-1 whitespace-nowrap",
          LEVEL_TEXT[entry.level],
          (isError || entry.level === "warn") && "font-medium",
        )}
      >
        {label ?? entry.level}
      </span>
      <pre className="min-w-0 py-1 font-mono wrap-anywhere whitespace-pre-wrap @max-xl:col-span-3 @max-xl:row-start-2 @max-xl:ps-2 @max-xl:pt-0">
        <span className="text-muted-foreground">
          <Highlighted term={term} text={entry.source} />
        </span>{" "}
        <Highlighted term={term} text={entry.message} />
      </pre>
      <span className="text-muted-foreground flex items-start justify-end pe-1 pt-0.5 @max-xl:col-start-4 @max-xl:row-span-2 @max-xl:row-start-1 pointer-coarse:[&_button]:size-10 pointer-fine:[&_button]:size-6 [&_svg]:size-3.5!">
        {entry.actions}
        <CopyButton
          content={`${entry.source} ${entry.message}`}
          data-run-log-copy=""
          size="icon-sm"
          tabIndex={isTabStop ? 0 : -1}
          variant="ghost"
        />
      </span>
    </m.li>
  );
};

/**
 * Keeps the newest line in view. The scroller is reversed, so its end is
 * scroll position 0 and the browser holds it there while lines come and go.
 */
const useFollow = (isEnabled: boolean, total: number) => {
  const shouldReduceMotion = useReducedMotion();
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const linesRef = React.useRef<HTMLOListElement>(null);
  const lastTop = React.useRef(0);
  // On the way back to the end after a press, until the reader takes over.
  const isReturning = React.useRef(false);
  // `released` comes back at the end of the log, `off` only with the switch.
  const [mode, setMode] = React.useState<"off" | "on" | "released">("on");
  const [seen, setSeen] = React.useState(total);
  const isOn = mode === "on";

  const onGrow = React.useEffectEvent((growth: number) => {
    const scroller = scrollerRef.current;
    const lines = linesRef.current;
    if (!scroller || !lines) return;
    if (isOn && isReturning.current) return;
    if (!isOn || scroller.scrollTop < 0) {
      scroller.scrollTop -= growth;

      return;
    }
    if (shouldReduceMotion || scroller.scrollHeight <= scroller.clientHeight)
      return;
    const moving = new DOMMatrixReadOnly(getComputedStyle(lines).transform).f;
    lines.animate(
      [
        { transform: `translateY(${Math.min(growth + moving, 80)}px)` },
        { transform: "none" },
      ],
      { duration: 200, easing: `cubic-bezier(${EASE.join(",")})` },
    );
  });

  React.useEffect(() => {
    const lines = linesRef.current;
    if (!isEnabled || !lines) return;
    let height = lines.offsetHeight;
    const observer = new ResizeObserver(() => {
      const growth = lines.offsetHeight - height;
      height = lines.offsetHeight;
      if (growth > 0) onGrow(growth);
    });
    observer.observe(lines);

    return () => observer.disconnect();
  }, [isEnabled]);

  const scrollToEnd = () => {
    scrollerRef.current?.scrollTo({
      behavior: shouldReduceMotion ? "auto" : "smooth",
      top: 0,
    });
  };

  const change = (next: typeof mode) => {
    setMode(next);
    setSeen(total);
  };

  return {
    isOn,
    linesRef,
    missed: isOn ? 0 : Math.max(total - seen, 0),
    onScroll: () => {
      const top = scrollerRef.current?.scrollTop ?? 0;
      const isUp = top < lastTop.current;
      lastTop.current = top;
      const isAtEnd = top >= -NEAR_END_PX;
      if (isAtEnd) isReturning.current = false;
      if (isOn && isUp && !isAtEnd && !isReturning.current) change("released");
      if (mode === "released" && isAtEnd) change("on");
    },
    // A line that lands on the way back moves the end further down.
    onScrollEnd: () => {
      if (isReturning.current) scrollToEnd();
    },
    onTakeOver: () => {
      isReturning.current = false;
    },
    scrollerRef,
    setFollowing: (isFollowing: boolean) => {
      change(isFollowing ? "on" : "off");
      isReturning.current = isFollowing && lastTop.current < 0;
      if (isFollowing) scrollToEnd();
    },
  };
};

/**
 * The output of a run as a compact console: search with highlighted matches,
 * level filters with counts, and copy on every line. Filters apply to the
 * current entries and survive updates. Lines change without announcements, so
 * a busy run stays quiet in a screen reader. Fills its container: put it in a
 * `CardPanel`.
 *
 * @example
 * <Card variant="secondary">
 *   <CardPanel>
 *     <RunLogs entries={entries} labels={labels} />
 *   </CardPanel>
 * </Card>
 */
export const RunLogs = ({
  className,
  entries,
  follow,
  labels,
}: RunLogsProps) => {
  const switchId = React.useId();
  const shouldReduceMotion = useReducedMotion();
  const [query, setQuery] = React.useState("");
  const [hidden, setHidden] = React.useState<readonly RunLogLevel[]>([]);
  const [shownEntries, setShownEntries] = React.useState(entries);
  const [change, setChange] = React.useState<Change>("data");
  const [tabStop, setTabStop] = React.useState<null | RunLogEntry["id"]>(null);
  const following = useFollow(!!follow, entries.length);
  if (shownEntries !== entries) {
    setShownEntries(entries);
    if (change !== "data") setChange("data");
  }

  const term = query.trim();
  const lowerTerm = term.toLowerCase();
  const visible = entries.filter(
    entry =>
      !hidden.includes(entry.level) &&
      (!lowerTerm ||
        entry.source.toLowerCase().includes(lowerTerm) ||
        entry.message.toLowerCase().includes(lowerTerm)),
  );
  const motion: Motion =
    shouldReduceMotion || change === "search"
      ? "none"
      : change === "data" && follow
        ? "fade"
        : "fold";
  const tabStopId = visible.some(({ id }) => id === tabStop)
    ? tabStop
    : visible.at(0)?.id;

  const search = (value: string) => {
    setQuery(value);
    setChange("search");
  };

  const lines = (
    <MotionFeatures>
      <ol
        className={cn(
          "grid grid-cols-[auto_auto_minmax(0,1fr)_auto] gap-x-3 p-2",
          follow && "mb-auto",
        )}
        onFocus={event => {
          const index = Array.from(
            event.currentTarget.querySelectorAll("[data-run-log-copy]"),
          ).indexOf(event.target);
          if (index >= 0) setTabStop(visible.at(index)?.id ?? null);
        }}
        onKeyDown={event => {
          const buttons = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              "li:not([inert]) [data-run-log-copy]",
            ),
          );
          const index = buttons.findIndex(button => button === event.target);
          if (index < 0) return;
          const target = {
            ArrowDown: index + 1,
            ArrowUp: index - 1,
            End: buttons.length - 1,
            Home: 0,
          }[event.key];
          if (target === undefined) return;
          event.preventDefault();
          buttons
            .at(Math.min(Math.max(target, 0), buttons.length - 1))
            ?.focus();
        }}
        ref={following.linesRef}
      >
        {/* Holds the level column at its widest name, so lines never shift. */}
        <li
          aria-hidden
          className="invisible col-span-full grid h-0 grid-cols-subgrid overflow-hidden font-mono text-xs font-medium"
        >
          <span className="col-start-2 grid *:col-start-1 *:row-start-1">
            {Object.values(labels.levels).map(name => (
              <span key={name}>{name}</span>
            ))}
          </span>
        </li>
        <AnimatePresence custom={motion} initial={false}>
          {visible.map(entry => (
            <Row
              entry={entry}
              isTabStop={entry.id === tabStopId}
              key={entry.id}
              label={labels.levels[entry.level]}
              motion={motion}
              term={term}
            />
          ))}
        </AnimatePresence>
      </ol>
      <AnimatePresence custom={motion} initial={false}>
        {!visible.length && (
          <m.div
            animate="show"
            className="overflow-hidden"
            custom={motion}
            exit="leave"
            initial="enter"
            key={entries.length ? "no-matches" : "empty"}
            variants={ROW_VARIANTS}
          >
            <EmptyMessage
              icon={
                entries.length ? (
                  <MagnifyingGlassMinusIcon aria-hidden />
                ) : (
                  <ListBulletsIcon aria-hidden />
                )
              }
              illustration={entries.length ? "search" : "history"}
              role="status"
            >
              {entries.length ? labels.noMatches : labels.empty}
            </EmptyMessage>
          </m.div>
        )}
      </AnimatePresence>
    </MotionFeatures>
  );

  return (
    <section
      aria-label={labels.title}
      className={cn("@container flex min-w-0 flex-col text-sm", className)}
      data-slot="run-logs"
    >
      <div className="flex flex-col gap-2 border-b p-2 @xl:flex-row @xl:items-center">
        <InputGroup className="min-w-0 flex-1">
          <InputGroupAddon>
            <MagnifyingGlassIcon aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            aria-label={labels.search}
            enterKeyHint="search"
            onChange={event => search(event.currentTarget.value)}
            onKeyDown={event => {
              if (event.key !== "Escape" || !query) return;
              event.preventDefault();
              event.stopPropagation();
              search("");
            }}
            placeholder={labels.search}
            type="search"
            value={query}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              aria-label={labels.clear}
              className={cn(
                "transition-opacity duration-150 motion-reduce:transition-none",
                !query && "pointer-events-none opacity-0",
              )}
              onClick={event => {
                search("");
                event.currentTarget
                  .closest('[data-slot="input-group"]')
                  ?.querySelector("input")
                  ?.focus();
              }}
              size="icon-xs"
              tabIndex={query ? undefined : -1}
            >
              <XIcon aria-hidden />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        <div
          aria-label={labels.levelsTitle}
          className="bg-muted no-scrollbar flex shrink-0 gap-0.5 overflow-x-auto rounded-lg p-0.75"
          role="group"
        >
          {LEVELS.filter(level => labels.levels[level]).map(level => {
            const isShown = !hidden.includes(level);

            return (
              <button
                aria-pressed={isShown}
                className="ease-fluid text-muted-foreground aria-pressed:bg-card dark:aria-pressed:bg-input aria-pressed:text-foreground aria-pressed:shadow-segment focus-visible:outline-ring hover:text-foreground flex h-7 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap transition-[color,background-color,box-shadow,scale] duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 motion-safe:active:scale-97 motion-reduce:transition-none @max-md:px-1.5 pointer-coarse:h-10"
                key={level}
                onClick={() => {
                  setChange("filter");
                  setHidden(
                    isShown
                      ? [...hidden, level]
                      : hidden.filter(item => item !== level),
                  );
                }}
                type="button"
              >
                <span
                  aria-hidden
                  className={cn(
                    "size-1.5 rounded-full transition-opacity duration-150 motion-reduce:transition-none @max-md:hidden",
                    LEVEL_DOT[level],
                    !isShown && "opacity-40",
                  )}
                />
                {labels.levels[level]}
                <SlidingNumber
                  value={entries.filter(entry => entry.level === level).length}
                />
              </button>
            );
          })}
        </div>
      </div>

      {follow ? (
        <div className="relative">
          <div
            aria-label={labels.title}
            aria-live="off"
            className="bg-muted/40 focus-visible:outline-ring flex h-80 flex-col-reverse overflow-y-auto overscroll-contain [overflow-anchor:none] focus-visible:outline-2 focus-visible:-outline-offset-2"
            onScroll={following.onScroll}
            onScrollEnd={following.onScrollEnd}
            onTouchMove={following.onTakeOver}
            onWheel={following.onTakeOver}
            ref={following.scrollerRef}
            role="log"
            tabIndex={0}
          >
            <div className="mb-auto">{lines}</div>
          </div>
          <MotionFeatures>
            <AnimatePresence initial={false}>
              {following.missed > 0 && (
                <m.div
                  animate={{ opacity: 1, y: 0 }}
                  className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center"
                  exit={{
                    opacity: 0,
                    transition: { duration: 0.12 },
                    y: shouldReduceMotion ? 0 : 6,
                  }}
                  initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 6 }}
                  transition={{ duration: 0.2, ease: EASE }}
                >
                  <Button
                    className="pointer-events-auto shadow-md"
                    onClick={() => following.setFollowing(true)}
                    size="sm"
                    variant="outline"
                  >
                    <ArrowDownIcon aria-hidden />
                    {follow.newEntries(following.missed)}
                  </Button>
                </m.div>
              )}
            </AnimatePresence>
          </MotionFeatures>
        </div>
      ) : (
        <div className="bg-muted/40">{lines}</div>
      )}

      <div className="text-muted-foreground flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t px-4 py-2 text-xs">
        <span>{labels.shown(visible.length)}</span>
        {follow && (
          <label
            className="text-foreground flex cursor-pointer items-center gap-2 font-medium"
            htmlFor={switchId}
          >
            {follow.label}
            <Switch
              checked={following.isOn}
              id={switchId}
              onCheckedChange={following.setFollowing}
              size="sm"
            />
          </label>
        )}
      </div>
    </section>
  );
};
