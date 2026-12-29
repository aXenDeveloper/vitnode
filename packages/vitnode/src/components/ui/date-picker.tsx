import { CalendarIcon, CaretDownIcon, XIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { Button } from "./button";
import { Calendar, type CalendarProps } from "./calendar";
import { fieldControlClassName } from "./field-styles";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

type DatePickerProps = Omit<
  React.ComponentProps<"button">,
  "children" | "defaultValue" | "onChange" | "value"
> & {
  /** Adds a "Clear" button to the popover, shown while a date is set, that calls `onChange` with `undefined`. */
  allowClear?: boolean;
  /** Extra props for the {@link Calendar} in the popover. */
  calendarProps?: Omit<
    Extract<CalendarProps, { mode: "single" }>,
    "mode" | "onSelect" | "selected"
  >;
  /**
   * How the trigger shows the date, in the UI language. Defaults to `{
   * dateStyle: "long" }`.
   */
  dateFormat?: Intl.DateTimeFormatOptions;
  /** Called with the picked date; the popover closes. */
  onChange?: (date: Date | undefined) => void;
  /** Shown while empty. Defaults to the translated "Pick a date". */
  placeholder?: string;
  /** The selected date. */
  value?: Date;
};

/**
 * A date field that opens a {@link Calendar} for one date. Its `onBlur`
 * fires only while the popover is closed, so opening the calendar does not
 * count as leaving the field.
 */
const DatePicker = ({
  value,
  onChange,
  placeholder,
  allowClear,
  calendarProps,
  dateFormat = DEFAULT_DATE_FORMAT,
  className,
  onBlur,
  onKeyDown,
  ...props
}: DatePickerProps) => {
  const t = useTranslations("core.global");
  const locale = useLocale();
  const dateFormatter = React.useMemo(
    () => new Intl.DateTimeFormat(locale, dateFormat),
    [dateFormat, locale],
  );
  const [open, setOpen] = React.useState(false);
  const valueRef = React.useRef<HTMLSpanElement>(null);

  const select = (date: Date | undefined) => {
    onChange?.(date);
    setOpen(false);
  };

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        render={
          <button
            className={cn(
              fieldControlClassName,
              "group/date-picker aria-expanded:not-aria-invalid:border-input relative flex h-10 w-full cursor-pointer items-center gap-2 ps-3 pe-2.5 text-start text-base tabular-nums select-none pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-0.75 pointer-fine:text-sm",
              className,
            )}
            onBlur={event => {
              if (!open) onBlur?.(event);
            }}
            onKeyDown={event => {
              onKeyDown?.(event);
              if (
                !event.defaultPrevented &&
                event.key === "ArrowDown" &&
                !open
              ) {
                event.preventDefault();
                event.currentTarget.click();
              }
            }}
            type="button"
            {...props}
          />
        }
      >
        <CalendarIcon
          aria-hidden
          className="text-muted-foreground size-4 shrink-0"
          weight="duotone"
        />
        <span
          className={cn("truncate", !value && "text-muted-foreground")}
          ref={valueRef}
        >
          {value
            ? dateFormatter.format(value)
            : (placeholder ?? t("calendar.pick_date"))}
        </span>
        <CaretDownIcon
          aria-hidden
          className="text-muted-foreground ease-fluid ms-auto size-3.5 shrink-0 transition-transform duration-150 group-aria-expanded/date-picker:rotate-180 motion-reduce:transition-none"
        />
      </PopoverTrigger>

      <PopoverContent
        align="start"
        aria-label={placeholder ?? t("calendar.pick_date")}
        className="w-auto gap-0 p-0"
      >
        <Calendar
          autoFocus
          defaultMonth={value}
          {...calendarProps}
          mode="single"
          onSelect={(date, _day, _modifiers, event) => {
            if (
              date &&
              event.detail &&
              !window.matchMedia("(prefers-reduced-motion: reduce)").matches
            ) {
              valueRef.current?.animate?.(
                [
                  {
                    opacity: 0,
                    transform: "translateY(4px)",
                    filter: "blur(2px)",
                  },
                  { opacity: 1, transform: "translateY(0)", filter: "blur(0)" },
                ],
                { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
              );
            }
            // Picking the selected day again reports no date. It keeps the day:
            // only Clear removes it.
            if (date) select(date);
            else setOpen(false);
          }}
          selected={value}
        />
        {allowClear && value ? (
          <div className="flex justify-end border-t p-2">
            <Button onClick={() => select(undefined)} size="sm" variant="ghost">
              <XIcon aria-hidden />
              {t("clear")}
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
};

const DEFAULT_DATE_FORMAT: Intl.DateTimeFormatOptions = { dateStyle: "long" };

export { DatePicker, type DatePickerProps };
