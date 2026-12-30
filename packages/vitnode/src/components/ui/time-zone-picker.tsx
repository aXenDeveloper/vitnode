import {
  GlobeHemisphereWestIcon,
  MagnifyingGlassIcon,
  MoonIcon,
  SunIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxMatch,
} from "./combobox";
import { InputGroupAddon, InputGroupButton } from "./input-group";
import { Skeleton } from "./skeleton";
import { SlidingNumber } from "./sliding-number";
import {
  dayDifference,
  matchTimeZone,
  offsetLabel,
  type TimeZoneDetails,
  timeZoneReader,
} from "./time-zone-details";
import { supportedTimeZones, timeZoneLabel } from "./time-zone-picker-utils";
import { TooltipWithContent } from "./tooltip";

export interface TimeZonePickerProps extends Pick<
  React.ComponentProps<"input">,
  | "aria-describedby"
  | "aria-invalid"
  | "aria-label"
  | "aria-labelledby"
  | "aria-required"
  | "className"
  | "disabled"
  | "id"
  | "name"
  | "onBlur"
  | "placeholder"
  | "ref"
> {
  /** Show local times at this instant. Defaults to the current time, updated every minute. */
  at?: Date;
  /** Supply a translated label to offer "auto" before the IANA zones. */
  autoLabel?: string;
  /** Show the search field and the list in place, for a card or a settings panel. */
  inline?: boolean;
  /** The zone listed first and compared with the others. Defaults to this device's zone. */
  localZone?: string;
  onChange: (zone: string) => void;
  value: string;
  /** Restrict choices to these IANA identifiers. */
  zones?: readonly string[];
}

interface ZoneGroup {
  [key: string]: unknown;
  id: "auto" | "list" | "local";
  items: string[];
}

const MINUTE = 60_000;

const onEveryMinute = (notify: () => void) => {
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(
      () => {
        notify();
        wait();
      },
      MINUTE - (Date.now() % MINUTE),
    );
  };
  wait();

  return () => clearTimeout(timer);
};
const never = () => () => undefined;

/** The current minute while `active`, and `null` on the server. */
const useMinute = (active: boolean) =>
  React.useSyncExternalStore(
    active ? onEveryMinute : never,
    () => (active ? Math.floor(Date.now() / MINUTE) : null),
    () => null,
  );

const ZoneRow = ({
  details,
  label,
  local,
  zone,
}: {
  details?: null | TimeZoneDetails;
  label: string;
  local?: null | TimeZoneDetails;
  zone: string;
}) => {
  const t = useTranslations("core.global.time_zone_picker");
  const locale = useLocale();
  const Icon =
    zone === "auto" || !details
      ? GlobeHemisphereWestIcon
      : details.isDay
        ? SunIcon
        : MoonIcon;
  const hours = details && local ? (details.offset - local.offset) / 60 : 0;
  const day = details && local ? dayDifference(details.wall, local.wall) : 0;
  const distance =
    hours > 0
      ? t("ahead", { hours })
      : hours < 0
        ? t("behind", { hours: -hours })
        : undefined;
  // Without a country, the first fact starts the line and needs no dot.
  const dot = details?.country ? "· " : "";

  return (
    <>
      <span
        aria-hidden
        className="bg-muted text-muted-foreground group-data-highlighted/option:bg-background group-data-highlighted/option:text-foreground ease-fluid grid size-8 shrink-0 place-items-center rounded-md transition-colors duration-150"
      >
        <Icon className="size-4" weight="duotone" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium wrap-anywhere">
          <ComboboxMatch>{details?.city ?? label}</ComboboxMatch>
        </span>
        {(details?.country ?? distance) && (
          <span className="text-muted-foreground flex min-w-0 gap-1 text-xs whitespace-nowrap">
            {details?.country && (
              <span className="truncate">
                <ComboboxMatch>{details.country}</ComboboxMatch>
              </span>
            )}
            {details?.abbreviation && (
              <span className="shrink-0 @max-sm/zones:hidden">
                {dot}
                {details.abbreviation}
              </span>
            )}
            {distance && (
              <span
                className={cn(
                  "shrink-0",
                  // The clock says it too; the country needs the room.
                  details?.country && "@max-sm/zones:hidden",
                )}
              >
                {dot}
                {distance}
              </span>
            )}
          </span>
        )}
      </span>
      {details && (
        <span className="flex shrink-0 flex-col items-end tabular-nums">
          <span className="font-medium">{details.clock}</span>
          <span className="text-muted-foreground flex gap-1 text-xs">
            {day !== 0 && (
              <>
                <span className="inline-block first-letter:uppercase">
                  {new Intl.RelativeTimeFormat(locale, {
                    numeric: "auto",
                  }).format(day, "day")}
                </span>
                <span aria-hidden>·</span>
              </>
            )}
            <bdi dir="ltr">{offsetLabel(details.offset)}</bdi>
          </span>
        </span>
      )}
    </>
  );
};

/** Holds the place of the rows, whose times depend on the reader's device. */
const PendingRows = ({ count }: { count: number }) => (
  <div aria-hidden className="flex flex-col p-1.25">
    {Array.from({ length: count }, (_, row) => (
      <div className="flex h-12 shrink-0 items-center gap-2.5 px-2.5" key={row}>
        <Skeleton className="size-8" />
        <span className="flex flex-1 flex-col gap-1.5">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-3 w-36" />
        </span>
        <Skeleton className="h-3.5 w-14" />
      </div>
    ))}
  </div>
);

/**
 * Search by city, country, former name, short name or UTC offset. The reader's
 * own zone comes first, and each row shows its local time and how far ahead or
 * behind it is. Lists each zone under its current name; `onChange` receives the
 * identifier the browser supports.
 *
 * @example
 * <TimeZonePicker aria-label="Time zone" onChange={setZone} value={zone} />
 */
export const TimeZonePicker = ({
  at,
  autoLabel,
  className,
  disabled,
  inline = false,
  localZone,
  name,
  onChange,
  placeholder,
  value,
  zones,
  ...input
}: TimeZonePickerProps) => {
  const tGlobal = useTranslations("core.global");
  const t = useTranslations("core.global.time_zone_picker");
  const locale = useLocale();
  const listRef = React.useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = React.useState(false);
  const [query, setQuery] = React.useState("");
  // Rows fade in while someone searches, never when the list first shows.
  const [searched, setSearched] = React.useState(false);
  const minute = useMinute(inline || mounted);
  const instant = at?.getTime() ?? (minute === null ? null : minute * MINUTE);
  const ready = minute !== null;
  const choices = React.useMemo(() => {
    const selected = timeZoneLabel(value);

    return (zones ?? supportedTimeZones()).filter(
      zone =>
        zone !== "auto" &&
        // A saved former name and its current one are the same choice.
        (zone === value || timeZoneLabel(zone) !== selected),
    );
  }, [value, zones]);
  const { details, local, mine } = React.useMemo(() => {
    if (!ready || instant === null) return {};
    const read = timeZoneReader(new Date(instant), locale);
    const home =
      localZone ?? new Intl.DateTimeFormat().resolvedOptions().timeZone;

    return {
      details: new Map(choices.map(zone => [zone, read(zone)])),
      local: read(home),
      mine: choices.find(zone => timeZoneLabel(zone) === timeZoneLabel(home)),
    };
  }, [choices, instant, locale, localZone, ready]);
  const groups = React.useMemo(() => {
    const offset = (zone: string) => details?.get(zone)?.offset ?? 0;
    const city = (zone: string) => details?.get(zone)?.city ?? zone;
    // West to east, like a row of clocks on a wall.
    const others = choices
      .filter(zone => zone !== mine)
      .toSorted(
        (a, b) => offset(a) - offset(b) || city(a).localeCompare(city(b)),
      );
    const all: ZoneGroup[] = [
      { id: "auto", items: autoLabel ? ["auto"] : [] },
      { id: "local", items: mine ? [mine] : [] },
      { id: "list", items: others },
    ];

    return all.filter(group => group.items.length > 0);
  }, [autoLabel, choices, details, mine]);
  const term = query.trim();
  const shown = React.useMemo(() => {
    if (!term) return groups;
    const ranked = groups
      .flatMap(group => group.items)
      .flatMap(zone => {
        if (zone === "auto") {
          return autoLabel?.toLowerCase().includes(term.toLowerCase())
            ? [{ rank: 0, zone }]
            : [];
        }
        const rank = matchTimeZone(term, zone, details?.get(zone));

        return rank === null ? [] : [{ rank, zone }];
      })
      .toSorted((a, b) => a.rank - b.rank);

    return ranked.length
      ? [{ id: "list" as const, items: ranked.map(({ zone }) => zone) }]
      : [];
  }, [autoLabel, details, groups, term]);
  const matches = term
    ? shown.reduce((sum, group) => sum + group.items.length, 0)
    : 0;
  const label = (zone: string) =>
    zone === "auto" && autoLabel ? autoLabel : timeZoneLabel(zone);
  const heading = (id: ZoneGroup["id"]): React.ReactNode => {
    if (term) {
      return t.rich("matches", {
        count: matches,
        number: () => <SlidingNumber value={matches} />,
      });
    }
    if (id === "local") return t("local");

    return id === "list" && mine ? t("all") : null;
  };

  // A list in place opens at the choice. The popup already does this itself.
  React.useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector("[aria-selected=true]");
    if (!inline || !list || !row) return;
    const below =
      row.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom;
    if (below > 0) list.scrollTop += below + list.clientHeight / 2;
    // Later choices are already in view, so only the first list scrolls.
  }, [inline, ready]);

  const size = choices.length + (autoLabel ? 1 : 0);
  const list = (
    <div
      className={cn(
        "@container/zones flex min-h-0 flex-col",
        // Searching a long list keeps its height, so nothing around it moves.
        size > 5 && "h-80",
      )}
    >
      <span aria-live="polite" className="sr-only">
        {matches > 0 && t("matches_status", { count: matches })}
      </span>
      <ComboboxEmpty className="m-auto flex empty:hidden">
        {tGlobal("results_not_found")}
      </ComboboxEmpty>
      {ready ? (
        <ComboboxList
          className="max-h-none flex-1 data-empty:hidden"
          ref={listRef}
        >
          {(group: ZoneGroup) => {
            const title = heading(group.id);

            return (
              <ComboboxGroup items={group.items} key={group.id}>
                {title && <ComboboxLabel>{title}</ComboboxLabel>}
                <ComboboxCollection>
                  {(zone: string, index: number) => (
                    <ComboboxItem
                      className={cn(
                        "min-h-12",
                        searched &&
                          index < 8 &&
                          "ease-fluid transition-[opacity,translate] duration-180 starting:opacity-0 motion-safe:starting:translate-y-1",
                      )}
                      key={zone}
                      value={zone}
                    >
                      <ZoneRow
                        details={details?.get(zone)}
                        label={label(zone)}
                        local={local}
                        zone={zone}
                      />
                    </ComboboxItem>
                  )}
                </ComboboxCollection>
              </ComboboxGroup>
            );
          }}
        </ComboboxList>
      ) : (
        <PendingRows count={Math.min(size, 6)} />
      )}
    </div>
  );

  return (
    <Combobox<string>
      autoHighlight
      disabled={disabled}
      filteredItems={shown}
      inline={inline}
      items={groups}
      itemToStringLabel={label}
      name={name}
      onInputValueChange={(next, { reason }) => {
        if (reason !== "input-change") return;
        setQuery(next);
        setSearched(true);
      }}
      onOpenChange={open => {
        if (!open || inline) return;
        setMounted(true);
        setQuery("");
        setSearched(false);
      }}
      onOpenChangeComplete={open => {
        if (open || inline) return;
        setMounted(false);
        setQuery("");
      }}
      onValueChange={zone => {
        if (zone !== null) onChange(zone);
      }}
      value={value}
      {...(inline ? { inputValue: query, open: true } : {})}
    >
      {inline ? (
        <div
          className={cn("flex min-w-0 flex-col", className)}
          data-slot="time-zone-picker"
        >
          <div className="px-2 pt-2">
            <ComboboxInput
              {...input}
              disabled={disabled}
              onKeyDown={event => {
                if (event.key !== "Escape" || !query) return;
                // The first Escape clears the search, the next closes a dialog.
                event.preventBaseUIHandler();
                event.stopPropagation();
                setQuery("");
              }}
              placeholder={placeholder ?? t("search")}
              showTrigger={false}
            >
              <InputGroupAddon>
                <MagnifyingGlassIcon aria-hidden weight="duotone" />
              </InputGroupAddon>
              <InputGroupAddon align="inline-end">
                <TooltipWithContent text={tGlobal("clear")}>
                  <InputGroupButton
                    aria-label={tGlobal("clear")}
                    className={cn(
                      "ease-fluid transition-[opacity,scale,visibility] duration-150 pointer-coarse:size-9",
                      !query && "invisible opacity-0 motion-safe:scale-90",
                    )}
                    onClick={event => {
                      setQuery("");
                      event.currentTarget
                        .closest("[data-slot=input-group]")
                        ?.querySelector("input")
                        ?.focus();
                    }}
                    size="icon-xs"
                  >
                    <XIcon aria-hidden />
                  </InputGroupButton>
                </TooltipWithContent>
              </InputGroupAddon>
            </ComboboxInput>
          </div>
          {list}
        </div>
      ) : (
        <>
          <ComboboxInput
            {...input}
            className={className}
            disabled={disabled}
            onFocus={({ currentTarget }) => {
              // Typing replaces the current zone. A click places its caret
              // after the focus, so select on the next frame.
              requestAnimationFrame(() => currentTarget.select());
            }}
            placeholder={placeholder ?? tGlobal("select_option")}
          />
          <ComboboxContent className="min-w-[min(22rem,var(--available-width))]">
            {list}
          </ComboboxContent>
        </>
      )}
    </Combobox>
  );
};
