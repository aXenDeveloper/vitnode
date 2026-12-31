import { CheckIcon, ClockIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "./input-group";
import { menuRowClassName } from "./menu-styles";
import { Popover, PopoverContent } from "./popover";
import { createTimeFormat, timeMinutes, timeString } from "./time-picker-utils";
import { TooltipWithContent } from "./tooltip";

/** Options for a time of day with minute precision. */
export interface TimePickerProps extends Omit<
  React.ComponentProps<"input">,
  | "children"
  | "defaultValue"
  | "max"
  | "min"
  | "onChange"
  | "step"
  | "type"
  | "value"
> {
  /** Initial `HH:mm` time for an uncontrolled picker. */
  defaultValue?: string;
  /** Display in 12 or 24 hours. Defaults to the locale's convention. */
  hourCycle?: 12 | 24;
  /** Display locale. Defaults to the active VitNode language. */
  locale?: string;
  /** Last allowed time, inclusive. Ignored if earlier than `min`. */
  max?: string;
  /** First allowed time and starting point for suggestions. Defaults to midnight. */
  min?: string;
  /** Receives `HH:mm` on selection or committed input, or `undefined` on clearing. */
  onChange?: (value: string | undefined) => void;
  /** Minutes between suggestions, default 15. Typing accepts any minute in range. */
  step?: number;
  /** Controlled `HH:mm` time, or `undefined` for an empty field. */
  value?: string;
}

const nowMinutes = () => {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
};

/** The suggested times: `count` of them, `interval` minutes apart from `first`. */
const suggestionRange = (
  min: string | undefined,
  max: string | undefined,
  step: number,
) => {
  const first = timeMinutes(min) ?? 0;
  const end = timeMinutes(max) ?? 1439;
  const last = end < first ? 1439 : end;
  const interval = Number.isInteger(step) && step > 0 ? step : 15;

  return {
    count: Math.floor((last - first) / interval) + 1,
    first,
    interval,
    last,
  };
};

interface Cursor {
  index: number;
  source: "closed" | "input" | "keyboard" | "pointer";
}

/**
 * An editable local time with a scrollable list of suggestions. Enter or blur
 * commits typed text. Malformed or out-of-range input restores the last time.
 * `name` submits the 24-hour string even when the input shows AM/PM.
 *
 * @example
 * <TimePicker aria-label="Send at" defaultValue="09:30" step={30} />
 */
export const TimePicker = (props: TimePickerProps) => {
  const {
    className,
    defaultValue,
    disabled,
    hourCycle,
    locale,
    max,
    min,
    name,
    onBlur,
    onChange,
    onClick,
    onKeyDown,
    placeholder,
    readOnly,
    step = 15,
    value,
    ...inputProps
  } = props;
  const appLocale = useLocale();
  const t = useTranslations("core.global");
  const anchor = React.useRef<HTMLDivElement>(null);
  const listId = React.useId();
  const [uncontrolled, setUncontrolled] = React.useState(defaultValue);
  const [draft, setDraft] = React.useState<string>();
  const [cursor, setCursor] = React.useState<Cursor>({
    index: 0,
    source: "closed",
  });
  const selected = timeMinutes("value" in props ? value : uncontrolled);
  const { format, parse } = React.useMemo(
    () => createTimeFormat(locale ?? appLocale, hourCycle),
    [locale, appLocale, hourCycle],
  );
  const { count, first, interval, last } = suggestionRange(min, max, step);
  const clamp = (index: number) => Math.max(0, Math.min(count - 1, index));
  const nearest = (minute: number) =>
    clamp(Math.round((minute - first) / interval));
  const open = cursor.source !== "closed" && !disabled && !readOnly;
  const index = clamp(cursor.index);
  // Keep the last highlight in place until the popup finishes fading out.
  const close = () => setCursor({ index, source: "closed" });

  const show = (text = draft) => {
    const minute = text === undefined ? selected : parse(text);
    setCursor({
      index:
        minute === undefined
          ? clamp(Math.ceil((nowMinutes() - first) / interval))
          : nearest(minute),
      source: "input",
    });
  };

  const commit = (minute: number | undefined) => {
    setDraft(undefined);
    close();
    if (
      minute === selected ||
      (minute !== undefined && (minute < first || minute > last))
    )
      return;
    const next = minute === undefined ? undefined : timeString(minute);
    if (!("value" in props)) setUncontrolled(next);
    onChange?.(next);
  };

  const commitDraft = () => {
    if (draft === undefined) {
      close();
      return;
    }
    commit(draft.trim() ? (parse(draft) ?? selected) : undefined);
  };

  return (
    <Popover
      onOpenChange={(next, details) => {
        if (!next && !anchor.current?.contains(details.event.target as Node))
          close();
      }}
      open={open}
    >
      <InputGroup className={className} ref={anchor}>
        <InputGroupInput
          autoComplete="off"
          {...inputProps}
          aria-activedescendant={open ? `${listId}-${index}` : undefined}
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-expanded={open}
          className="tabular-nums"
          disabled={disabled}
          onBlur={event => {
            commitDraft();
            onBlur?.(event);
          }}
          onChange={event => {
            const text = event.target.value;
            setDraft(text);
            show(text);
          }}
          onClick={event => {
            onClick?.(event);
            if (!event.defaultPrevented && !readOnly && !open) show();
          }}
          onKeyDown={event => {
            onKeyDown?.(event);
            if (
              event.defaultPrevented ||
              event.nativeEvent.isComposing ||
              readOnly
            )
              return;
            const { key } = event;
            if (key === "Escape" && (open || draft !== undefined)) {
              event.preventDefault();
              event.stopPropagation();
              if (open) close();
              else setDraft(undefined);
            } else if (key === "Enter" && (open || draft !== undefined)) {
              event.preventDefault();
              if (open && (cursor.source !== "input" || draft === undefined))
                commit(first + index * interval);
              else commitDraft();
            } else if (
              key === "ArrowUp" ||
              key === "ArrowDown" ||
              (open && (key === "PageUp" || key === "PageDown"))
            ) {
              event.preventDefault();
              if (!open) return show();
              const jump = key.startsWith("Page")
                ? Math.max(1, Math.round(60 / interval))
                : 1;
              setCursor({
                index: clamp(index + (key.endsWith("Up") ? -jump : jump)),
                source: "keyboard",
              });
            }
          }}
          placeholder={placeholder ?? format(540)}
          readOnly={readOnly}
          role="combobox"
          value={draft ?? (selected === undefined ? "" : format(selected))}
        />
        <InputGroupAddon align="inline-end">
          <TooltipWithContent text={t("select_option")}>
            <InputGroupButton
              aria-controls={open ? listId : undefined}
              aria-expanded={open}
              aria-haspopup="listbox"
              aria-label={t("select_option")}
              disabled={!!disabled || !!readOnly}
              onClick={() => {
                if (open) close();
                else {
                  anchor.current
                    ?.querySelector("input")
                    ?.focus({ preventScroll: true });
                  show();
                }
              }}
              onMouseDown={event => event.preventDefault()}
              size="icon-sm"
              tabIndex={-1}
            >
              <ClockIcon aria-hidden weight="duotone" />
            </InputGroupButton>
          </TooltipWithContent>
        </InputGroupAddon>
        {name && (
          <input
            disabled={disabled}
            form={inputProps.form}
            name={name}
            type="hidden"
            value={selected === undefined ? "" : timeString(selected)}
          />
        )}
      </InputGroup>

      <PopoverContent
        align="start"
        anchor={anchor}
        aria-label={inputProps["aria-label"] ?? t("select_option")}
        aria-labelledby={inputProps["aria-labelledby"] ?? inputProps.id}
        className="no-scrollbar max-h-[min(--spacing(60),var(--available-height))] w-(--anchor-width) gap-0 rounded-lg p-1.25 tabular-nums"
        finalFocus={false}
        id={listId}
        initialFocus={false}
        onMouseDown={event => event.preventDefault()}
        role="listbox"
      >
        <TimeOptions
          count={count}
          first={first}
          format={format}
          index={index}
          interval={interval}
          listId={listId}
          onPick={commit}
          onPoint={setCursor}
          selected={selected}
          source={cursor.source}
        />
      </PopoverContent>
    </Popover>
  );
};

// Keep the rows out of the closed field's render path, even for one-minute steps.
const TimeOptions = ({
  count,
  source,
  first,
  format,
  index,
  interval,
  listId,
  onPick,
  onPoint,
  selected,
}: {
  count: number;
  first: number;
  format: (minutes: number) => string;
  index: number;
  interval: number;
  listId: string;
  onPick: (minutes: number) => void;
  onPoint: (cursor: Cursor) => void;
  selected?: number;
  source: Cursor["source"];
}) => {
  const list = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (source === "closed" || source === "pointer") return;
    list.current?.children[index + 1]?.scrollIntoView({
      block: source === "input" ? "center" : "nearest",
    });
  }, [index, source]);

  // Moving the highlight should not reformat up to 1,440 times per keystroke.
  const rows = React.useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const minute = first + i * interval;
        return (
          <div
            aria-selected={selected === minute}
            className={cn(
              menuRowClassName,
              "justify-between aria-selected:font-medium",
            )}
            data-index={i}
            id={`${listId}-${i}`}
            key={minute}
            role="option"
          >
            {format(minute)}
            {selected === minute && <CheckIcon aria-hidden />}
          </div>
        );
      }),
    [count, first, format, interval, listId, selected],
  );

  return (
    <div
      className="relative shrink-0"
      onClick={event => {
        const row = (event.target as Element).closest<HTMLElement>(
          "[data-index]",
        );
        if (row) onPick(first + Number(row.dataset.index) * interval);
      }}
      onPointerMove={event => {
        if (event.pointerType !== "mouse") return;
        const row = (event.target as Element).closest<HTMLElement>(
          "[data-index]",
        );
        const next = Number(row?.dataset.index);
        if (row && next !== index) onPoint({ index: next, source: "pointer" });
      }}
      ref={list}
      role="presentation"
    >
      <div
        aria-hidden
        className={cn(
          "bg-accent pointer-events-none absolute inset-x-0 top-0 min-h-8.5 rounded-sm pointer-coarse:min-h-11",
          source === "pointer" &&
            "ease-fluid motion-safe:transition-transform motion-safe:duration-150",
        )}
        style={{ transform: `translateY(${index * 100}%)` }}
      />
      {rows}
    </div>
  );
};
