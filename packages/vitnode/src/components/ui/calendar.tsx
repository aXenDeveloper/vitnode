import {
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import {
  type Chevron,
  type DayButton,
  DayPicker,
  type Root as DayPickerRoot,
  getDefaultClassNames,
  useDayPicker,
  type WeekNumber,
} from "react-day-picker";
import {
  type DateTimeFormatOptions,
  useFormatter,
  useLocale,
  useTranslations,
} from "use-intl";

import { type ButtonProps, buttonVariants } from "./button";
import { getFirstDayOfWeek, toDateString } from "./calendar-utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

/**
 * Props of {@link Calendar}: every `react-day-picker` `DayPicker` prop, plus
 * the nav buttons' `buttonVariant`.
 */
type CalendarProps = React.ComponentProps<typeof DayPicker> & {
  buttonVariant?: ButtonProps["variant"];
};

const CalendarRoot = ({
  className,
  rootRef,
  ...props
}: React.ComponentProps<typeof DayPickerRoot>) => {
  const { months, dayPickerProps } = useDayPicker();
  const month = months[0]?.date.getTime();
  const previous = React.useRef(month);
  const pointer = React.useRef(false);
  const ref = React.useRef<HTMLDivElement>(null);

  // Keep the live grid and its focus intact. Explicit animation props defer
  // to DayPicker, including custom enter/exit classes.
  React.useLayoutEffect(() => {
    const root = ref.current;
    const from = previous.current;
    previous.current = month;
    if (
      !root ||
      !pointer.current ||
      from === month ||
      from === undefined ||
      month === undefined ||
      dayPickerProps.animate !== undefined
    )
      return;

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const offset =
      (month > from ? 14 : -14) * (root.matches(":dir(rtl)") ? -1 : 1);
    const easing = "cubic-bezier(0.22, 1, 0.36, 1)";
    const animations = Array.from(
      root.querySelectorAll("tbody, span[role=status]"),
      part => {
        const weeks = part.tagName === "TBODY";
        const start =
          weeks && !reduced ? { transform: `translateX(${offset}px)` } : {};
        return part.animate?.([{ opacity: 0, ...start }, { opacity: 1 }], {
          duration: reduced ? 150 : 200,
          easing,
        });
      },
    );

    return () => {
      for (const animation of animations) animation?.cancel();
    };
  }, [dayPickerProps.animate, month]);

  return (
    <div
      className={cn(className)}
      data-slot="calendar"
      onKeyDownCapture={() => {
        pointer.current = false;
      }}
      onPointerDownCapture={() => {
        pointer.current = true;
      }}
      ref={rootRef ?? ref}
      {...props}
    />
  );
};

const CalendarNavButton = (props: React.ComponentProps<"button">) => (
  <Tooltip>
    <TooltipTrigger render={<button {...props} />} />
    <TooltipContent>{props["aria-label"]}</TooltipContent>
  </Tooltip>
);

const CalendarChevron = ({
  className,
  orientation,
  ...props
}: React.ComponentProps<typeof Chevron>) => {
  if (orientation === "left") {
    return (
      <CaretLeftIcon
        aria-hidden
        className={cn("size-4 rtl:rotate-180", className)}
        {...props}
      />
    );
  }

  if (orientation === "right") {
    return (
      <CaretRightIcon
        aria-hidden
        className={cn("size-4 rtl:rotate-180", className)}
        {...props}
      />
    );
  }

  return (
    <CaretDownIcon aria-hidden className={cn("size-4", className)} {...props} />
  );
};

const CalendarWeekNumber = ({
  children,
  ...props
}: React.ComponentProps<typeof WeekNumber>) => (
  <td {...props}>
    <div className="flex size-(--cell-size) items-center justify-center text-center">
      {children}
    </div>
  </td>
);

/**
 * A `react-day-picker` calendar styled for VitNode. Without a `locale` prop it
 * follows the UI language: month captions are formatted in it, the week starts
 * on its first day, and the accessibility labels are translated. Shows outside
 * days by default and reserves six weeks in single mode. Pass `fixedWeeks={false}`
 * for a variable height. Navigation buttons default to `"ghost"`.
 */
const Calendar = ({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = "label",
  buttonVariant = "ghost",
  locale,
  formatters,
  components,
  labels,
  ...props
}: CalendarProps) => {
  const t = useTranslations("core.global.calendar");
  const intlLocale = useLocale();
  const format = useFormatter();
  const defaultClassNames = getDefaultClassNames();
  const followsIntlLocale = !locale;
  const single = props.mode === "single";
  const calendarTimeZone =
    props.timeZone ?? new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const formatIntl = (date: Date, options: DateTimeFormatOptions) =>
    format.dateTime(date, { ...options, timeZone: calendarTimeZone });
  const formatCaption = (month: Date) =>
    formatIntl(month, { month: "long", year: "numeric" });

  return (
    <DayPicker
      captionLayout={captionLayout}
      className={cn(
        "group/calendar not-prose bg-card text-card-foreground max-w-full p-2.5 [--cell-radius:var(--radius-md)] [--cell-size:var(--day-size)] [--day-size:--spacing(8.5)] in-data-[slot=card-content]:bg-transparent in-data-[slot=popover-content]:bg-transparent pointer-coarse:[--day-size:--spacing(10)]",
        className,
      )}
      classNames={{
        root: cn("w-fit", defaultClassNames.root),
        months: cn(
          "relative flex flex-col gap-4 md:flex-row",
          defaultClassNames.months,
        ),
        month: cn(
          "flex max-w-full min-w-0 flex-col gap-1",
          props.showWeekNumber
            ? "w-[calc(var(--cell-size)*8)]"
            : "w-[calc(var(--cell-size)*7)]",
          defaultClassNames.month,
        ),
        nav: cn(
          "pointer-events-none absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1",
          defaultClassNames.nav,
        ),
        button_previous: cn(
          buttonVariants({ variant: buttonVariant, size: "icon-sm" }),
          "pointer-events-auto p-0 focus-visible:-outline-offset-2 aria-disabled:opacity-35 pointer-coarse:size-10",
          defaultClassNames.button_previous,
        ),
        button_next: cn(
          buttonVariants({ variant: buttonVariant, size: "icon-sm" }),
          "pointer-events-auto p-0 focus-visible:-outline-offset-2 aria-disabled:opacity-35 pointer-coarse:size-10",
          defaultClassNames.button_next,
        ),
        month_caption: cn(
          "flex h-8 w-full items-center justify-center px-8 pointer-coarse:h-10 pointer-coarse:px-10",
          defaultClassNames.month_caption,
        ),
        dropdowns: cn(
          "flex h-(--cell-size) w-full items-center justify-center gap-1.5 text-sm font-medium",
          defaultClassNames.dropdowns,
        ),
        dropdown_root: cn(
          "hover:bg-accent hover:text-accent-foreground has-focus-visible:outline-ring relative rounded-(--cell-radius) has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
          defaultClassNames.dropdown_root,
        ),
        dropdown: cn(
          "bg-popover absolute inset-0 cursor-pointer opacity-0",
          defaultClassNames.dropdown,
        ),
        caption_label: cn(
          "truncate font-semibold select-none",
          captionLayout === "label"
            ? "text-sm"
            : "[&>svg]:text-muted-foreground flex h-8 items-center gap-1 rounded-(--cell-radius) ps-2 pe-1 text-sm [&>svg]:size-3.5",
          defaultClassNames.caption_label,
        ),
        month_grid: cn(
          "w-full table-fixed border-collapse",
          defaultClassNames.month_grid,
        ),
        weekdays: cn("flex", defaultClassNames.weekdays),
        weekday: cn(
          "text-muted-foreground h-6.5 min-w-0 flex-1 truncate text-center text-xs leading-6.5 font-medium select-none",
          defaultClassNames.weekday,
        ),
        week: cn("flex w-full", defaultClassNames.week),
        week_number_header: cn(
          "w-(--cell-size) select-none",
          defaultClassNames.week_number_header,
        ),
        week_number: cn(
          "text-muted-foreground text-xs select-none",
          defaultClassNames.week_number,
        ),
        day: cn(
          "group/day relative flex h-(--cell-size) min-w-0 flex-1 items-center justify-center rounded-(--cell-radius) text-center text-sm tabular-nums select-none [&:last-child[data-selected=true]_button]:rounded-e-(--cell-radius)",
          single ? "p-0.5" : "p-0",
          props.showWeekNumber
            ? "[&:nth-child(2)[data-selected=true]_button]:rounded-s-(--cell-radius)"
            : "[&:first-child[data-selected=true]_button]:rounded-s-(--cell-radius)",
          defaultClassNames.day,
        ),
        range_start: cn(
          "bg-primary/10 after:bg-primary/10 relative isolate z-0 rounded-s-(--cell-radius) after:absolute after:inset-y-0 after:end-0 after:w-4",
          defaultClassNames.range_start,
        ),
        range_middle: cn("rounded-none", defaultClassNames.range_middle),
        range_end: cn(
          "bg-primary/10 after:bg-primary/10 relative isolate z-0 rounded-e-(--cell-radius) after:absolute after:inset-y-0 after:start-0 after:w-4",
          defaultClassNames.range_end,
        ),
        today: cn(
          "font-semibold [&_button]:font-semibold",
          defaultClassNames.today,
        ),
        outside: cn(
          "text-muted-foreground aria-selected:text-muted-foreground",
          defaultClassNames.outside,
        ),
        disabled: cn(
          "text-muted-foreground opacity-50",
          defaultClassNames.disabled,
        ),
        hidden: cn("invisible", defaultClassNames.hidden),
        ...classNames,
      }}
      components={{
        Root: CalendarRoot,
        Chevron: CalendarChevron,
        PreviousMonthButton: CalendarNavButton,
        NextMonthButton: CalendarNavButton,
        DayButton: CalendarDayButton,
        WeekNumber: CalendarWeekNumber,
        ...components,
      }}
      fixedWeeks={single}
      formatters={{
        formatMonthDropdown: date =>
          followsIntlLocale
            ? formatIntl(date, { month: "short" })
            : date.toLocaleString(locale.code, { month: "short" }),
        ...(followsIntlLocale && {
          formatCaption,
          formatWeekdayName: date => formatIntl(date, { weekday: "short" }),
        }),
        ...formatters,
      }}
      labels={{
        ...(followsIntlLocale && {
          labelGrid: formatCaption,
          labelWeekday: date => formatIntl(date, { weekday: "long" }),
          labelDayButton: (date, modifiers) =>
            [
              formatIntl(date, { dateStyle: "full" }),
              modifiers.today && t("today"),
              modifiers.selected && t("selected"),
            ]
              .filter(Boolean)
              .join(", "),
        }),
        labelPrevious: () => t("previous_month"),
        labelNext: () => t("next_month"),
        labelMonthDropdown: () => t("month"),
        labelYearDropdown: () => t("choose_year"),
        labelNav: () => t("navigation"),
        labelWeekNumber: week => t("week_number", { week }),
        labelWeekNumberHeader: () => t("week_number_header"),
        ...labels,
      }}
      locale={locale}
      showOutsideDays={showOutsideDays}
      weekStartsOn={
        followsIntlLocale ? getFirstDayOfWeek(intlLocale) : undefined
      }
      {...props}
    />
  );
};

/**
 * The button for one day, used by {@link Calendar}; it takes focus when the day
 * is focused and exposes the selection and range state as `data-*` attributes.
 */
const CalendarDayButton = ({
  className,
  day,
  modifiers,
  onClick,
  ...props
}: React.ComponentProps<typeof DayButton>) => {
  const ref = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    // oxlint-disable-next-line react-you-might-not-need-an-effect/no-event-handler
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);

  return (
    <button
      aria-current={modifiers.today ? "date" : undefined}
      className={cn(
        "ease-fluid outline-ring relative isolate z-10 flex size-full min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-(--cell-radius) text-sm leading-none font-normal text-inherit tabular-nums transition-[background-color,color,scale] duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:transition-none disabled:cursor-default aria-disabled:cursor-default motion-safe:enabled:not-aria-disabled:not-focus-visible:active:scale-97 [&>span]:text-xs [&>span]:opacity-70",
        modifiers.today &&
          "after:absolute after:bottom-1 after:size-0.75 after:rounded-full after:bg-current after:opacity-60 has-[>span]:after:hidden",
        modifiers.range_middle
          ? "bg-primary/10 text-foreground hover:bg-primary/25 rounded-none"
          : modifiers.selected
            ? "bg-primary text-primary-foreground focus-visible:outline-primary-foreground font-semibold"
            : "hover:enabled:not-aria-disabled:bg-foreground/5",
        className,
      )}
      data-day={toDateString(day.date)}
      data-range-end={modifiers.range_end}
      data-range-middle={modifiers.range_middle}
      data-range-start={modifiers.range_start}
      data-selected-single={
        modifiers.selected &&
        !modifiers.range_start &&
        !modifiers.range_end &&
        !modifiers.range_middle
      }
      onClick={event => {
        if (
          event.detail &&
          !modifiers.selected &&
          !modifiers.disabled &&
          !window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
          event.currentTarget.animate?.(
            [{ transform: "scale(0.97)" }, { transform: "scale(1)" }],
            { duration: 150, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
          );
        }
        onClick?.(event);
      }}
      ref={ref}
      type="button"
      {...props}
    />
  );
};

export { Calendar, CalendarDayButton, type CalendarProps };
export type { DateRange, Matcher } from "react-day-picker";
