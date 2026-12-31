import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import { LockIcon, MinusIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import { RevealPanel } from "@/components/reveal-panel";

import { Checkbox } from "./checkbox";
import { SlidingNumber } from "./sliding-number";
import { Switch } from "./switch";
import { TooltipWithContent } from "./tooltip";

/** One way to deliver, shown as a column. */
export interface NotificationChannel {
  icon?: PhosphorIcon;
  id: string;
  /** Column heading. Keep it to a word or two: columns are 48px wide on phones. */
  label: string;
}

/** One kind of notification, shown as a row. */
export interface NotificationKind {
  /** Ids of the channels this kind can use. The other columns show a dash. Defaults to all. */
  channels?: readonly string[];
  /** How many of these were sent in the period `summary` describes. */
  count?: number;
  description?: React.ReactNode;
  /** A control under the label, such as an email frequency. It opens and closes as you add and drop it. */
  details?: React.ReactNode;
  /** Heading of the block this row belongs to. Give the rows of a block one after another. */
  group?: string;
  /** Leading icon tile, hidden where the list is narrow. */
  icon?: React.ReactNode;
  id: string;
  label: string;
  /** Why nobody can change this row, shown on its lock. */
  locked?: string;
  /** Meant for this member. The switch in `personalLabel` keeps only these kinds. */
  personal?: boolean;
}

/** The channels each kind uses, by kind id. A missing or empty list keeps it quiet. */
export type NotificationPreferencesValue = Record<string, readonly string[]>;

export interface NotificationPreferencesProps {
  /** The columns, two or three of them. */
  channels: readonly NotificationChannel[];
  className?: string;
  /** Shows the marks and lets nobody change them. */
  disabled?: boolean;
  /** Position of the column headings while the page scrolls, such as `sticky top-20`. */
  headClassName?: string;
  /** The rows, in order. */
  kinds: readonly NotificationKind[];
  /** Accessible name of the table. */
  label: string;
  /** Read out in place of a channel the kind can't use. */
  notAvailableLabel: string;
  onValueChange: (value: NotificationPreferencesValue) => void;
  /** Adds a switch with this label that keeps only the `personal` kinds and gives the rest back when turned off. */
  personalLabel?: string;
  /** Shows what the choices add up to. Needs `count` on the kinds. */
  summary?: {
    /** The line under the bar, such as "About 7 a day would reach you." */
    description?: (reached: number) => React.ReactNode;
    /** The line beside the number, such as "of 128 last week". */
    total: (total: number) => React.ReactNode;
  };
  value: NotificationPreferencesValue;
}

const COLUMN = "w-12 last:w-14 last:pe-2 @md:w-20 @md:last:w-20 @md:last:pe-0";

const isOn = (value: NotificationPreferencesValue, kindId: string) =>
  (value[kindId]?.length ?? 0) > 0;

const sumOf = (kinds: readonly NotificationKind[]) =>
  kinds.reduce((sum, { count = 0 }) => sum + count, 0);

const Summary = ({
  kinds,
  summary,
  value,
}: Pick<NotificationPreferencesProps, "kinds" | "value"> & {
  summary: NonNullable<NotificationPreferencesProps["summary"]>;
}) => {
  const reached = sumOf(kinds.filter(({ id }) => isOn(value, id)));
  const total = sumOf(kinds);
  const [first] = React.useState(reached);
  const [hasChanged, setHasChanged] = React.useState(false);
  if (!hasChanged && reached !== first) setHasChanged(true);
  const description = summary.description?.(reached);

  return (
    <div className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-end justify-between gap-x-3">
        <SlidingNumber
          className="text-3xl leading-none font-semibold tracking-tight"
          value={reached}
        />
        <span className="text-muted-foreground text-sm tabular-nums">
          {summary.total(total)}
        </span>
      </div>
      <div aria-hidden className="flex h-1.5 gap-0.5">
        {kinds.map(({ count = 0, id }) =>
          count > 0 ? (
            <span
              className="bg-muted min-w-1 basis-0 overflow-hidden rounded-full"
              key={id}
              style={{ flexGrow: count }}
            >
              <span
                className={cn(
                  "bg-primary ease-fluid block size-full origin-left rounded-full transition-[scale,opacity] duration-300 motion-reduce:transition-opacity rtl:origin-right",
                  !isOn(value, id) && "scale-x-0 opacity-0 duration-200",
                )}
              />
            </span>
          ) : null,
        )}
      </div>
      {description ? (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {description}
        </p>
      ) : null}
      <p className="sr-only" role="status">
        {hasChanged ? (
          <>
            {reached} {summary.total(total)}. {description}
          </>
        ) : null}
      </p>
    </div>
  );
};

/** Keeps the `personal` kinds only. Turning it off gives back what it took. */
const PersonalSwitch = ({
  channels,
  disabled,
  kinds,
  label,
  onValueChange,
  value,
}: Pick<
  NotificationPreferencesProps,
  "channels" | "disabled" | "kinds" | "onValueChange" | "value"
> & { label: string }) => {
  const id = React.useId();
  const [taken, setTaken] = React.useState<NotificationPreferencesValue>({});
  const others = kinds.filter(kind => !kind.personal && !kind.locked);

  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-t px-4 py-3">
      <label className="cursor-pointer text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <Switch
        checked={others.every(kind => !isOn(value, kind.id))}
        disabled={disabled}
        id={id}
        onCheckedChange={checked => {
          if (checked) setTaken(value);
          onValueChange({
            ...value,
            ...Object.fromEntries(
              others.map(kind => [
                kind.id,
                checked
                  ? []
                  : (taken[kind.id] ??
                    kind.channels ??
                    channels.map(channel => channel.id)),
              ]),
            ),
          });
        }}
      />
    </div>
  );
};

const NAV = "[data-nav]";

/** The nearest mark the arrow leads to, in the same column when it moves up or down. */
const markFrom = (mark: HTMLElement, key: string): HTMLElement | undefined => {
  const table = mark.closest("table");
  const row = mark.closest("tr");
  if (!table || !row) return undefined;
  const inRow = [...row.querySelectorAll<HTMLElement>(NAV)];
  const inColumn = [...table.querySelectorAll<HTMLElement>(NAV)].filter(
    item => item.dataset.nav === mark.dataset.nav,
  );
  const isRtl = getComputedStyle(table).direction === "rtl";
  const step = isRtl ? -1 : 1;

  switch (key) {
    case "ArrowDown":
      return inColumn[inColumn.indexOf(mark) + 1];
    case "ArrowLeft":
      return inRow[inRow.indexOf(mark) - step];
    case "ArrowRight":
      return inRow[inRow.indexOf(mark) + step];
    case "ArrowUp":
      return inColumn[inColumn.indexOf(mark) - 1];
    case "End":
      return inColumn.at(-1);
    case "Home":
      return inColumn[0];
    default:
      return undefined;
  }
};

const groupsOf = (kinds: readonly NotificationKind[]) => {
  const groups: { kinds: NotificationKind[]; label?: string }[] = [];
  for (const kind of kinds) {
    const last = groups.at(-1);
    if (last && last.label === kind.group) last.kinds.push(kind);
    else groups.push({ kinds: [kind], label: kind.group });
  }

  return groups;
};

/**
 * What may interrupt a member: a row per kind of notification, a column per
 * channel and a mark where they meet. With `summary` and the `count` of each
 * kind it also says how many would get through. The caller owns the value and
 * saves it.
 *
 * One mark is in the tab order. Arrow keys move between marks, Home and End go
 * to the first and last kind of a channel.
 *
 * Cells bring their own padding, so render it flush in a `CardPanel`.
 *
 * @example
 * <NotificationPreferences
 *   channels={[{ id: "app", label: "In the app" }, { id: "email", label: "Email" }]}
 *   kinds={[{ id: "replies", label: "Replies" }, { id: "news", label: "News" }]}
 *   label="Notifications"
 *   notAvailableLabel="Not available"
 *   onValueChange={setValue}
 *   value={value}
 * />
 */
export const NotificationPreferences = ({
  channels,
  className,
  disabled = false,
  headClassName,
  kinds,
  label,
  notAvailableLabel,
  onValueChange,
  personalLabel,
  summary,
  value,
}: NotificationPreferencesProps) => {
  const id = React.useId();
  const [active, setActive] = React.useState<null | string>(null);
  const offers = (kind: NotificationKind, channelId: string) =>
    kind.channels?.includes(channelId) ?? true;
  const marks = kinds.flatMap(kind =>
    channels
      .filter(channel => offers(kind, channel.id))
      .map(channel => `${kind.id} ${channel.id}`),
  );
  const tabStop = active && marks.includes(active) ? active : marks[0];
  const hasCounts = kinds.some(({ count }) => count !== undefined);

  const toggle = (kindId: string, channelId: string) => {
    const current = value[kindId] ?? [];
    onValueChange({
      ...value,
      [kindId]: current.includes(channelId)
        ? current.filter(item => item !== channelId)
        : [...current, channelId],
    });
  };

  return (
    <div
      className={cn("@container bg-inherit", className)}
      data-slot="notification-preferences"
    >
      {summary ? (
        <Summary kinds={kinds} summary={summary} value={value} />
      ) : null}
      {personalLabel ? (
        <PersonalSwitch
          channels={channels}
          disabled={disabled}
          kinds={kinds}
          label={personalLabel}
          onValueChange={onValueChange}
          value={value}
        />
      ) : null}

      <table
        aria-label={label}
        className="w-full bg-inherit text-sm"
        onKeyDown={event => {
          if (!(event.target instanceof HTMLElement)) return;
          const mark = event.target.closest<HTMLElement>(NAV);
          if (!mark || event.altKey || event.ctrlKey || event.metaKey) return;
          const next = markFrom(mark, event.key);
          if (!next) return;
          event.preventDefault();
          next.focus();
        }}
        role="grid"
      >
        <thead className="bg-inherit">
          <tr className="bg-inherit">
            <th
              className={cn(
                "bg-inherit p-0 text-start shadow-[inset_0_-1px_0_var(--border)]",
                headClassName,
              )}
              scope="col"
            >
              <span className="sr-only">{label}</span>
            </th>
            {channels.map(({ icon: Icon, id: channelId, label: name }) => (
              <th
                className={cn(
                  COLUMN,
                  "text-muted-foreground bg-inherit pt-3 pb-2 align-bottom text-xs leading-tight font-medium shadow-[inset_0_-1px_0_var(--border)]",
                  headClassName,
                )}
                key={channelId}
                scope="col"
              >
                <span className="flex flex-col items-center gap-1 text-center text-balance">
                  {Icon ? (
                    <Icon aria-hidden className="size-4" weight="duotone" />
                  ) : null}
                  {name}
                  {hasCounts ? (
                    <SlidingNumber
                      className="text-foreground"
                      value={sumOf(
                        kinds.filter(kind =>
                          value[kind.id]?.includes(channelId),
                        ),
                      )}
                    />
                  ) : null}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        {groupsOf(kinds).map(group => (
          <tbody
            className="[&:last-child>tr:last-child]:border-b-0"
            key={group.label ?? ""}
          >
            {group.label ? (
              <tr className="bg-muted/40 border-b">
                <th
                  className="text-muted-foreground px-4 py-2 text-start text-xs font-medium"
                  colSpan={channels.length + 1}
                  scope="rowgroup"
                >
                  {group.label}
                </th>
              </tr>
            ) : null}
            {group.kinds.map(kind => {
              const lockId = `${id}-${kind.id}-lock`;
              const isReadOnly = disabled || Boolean(kind.locked);

              return (
                <React.Fragment key={kind.id}>
                  <tr data-kind={kind.id}>
                    <th
                      className="py-2.5 ps-4 pe-3 text-start font-normal"
                      scope="row"
                    >
                      <div className="flex items-center gap-3">
                        {kind.icon ? (
                          <span className="shrink-0 @max-md:hidden">
                            {kind.icon}
                          </span>
                        ) : null}
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span
                            className={cn(
                              "flex items-center gap-1.5 leading-snug font-medium text-pretty wrap-anywhere transition-colors duration-200 motion-reduce:transition-none",
                              !isOn(value, kind.id) && "text-muted-foreground",
                            )}
                          >
                            {kind.locked ? (
                              <TooltipWithContent text={kind.locked}>
                                <span
                                  aria-label={kind.locked}
                                  className="focus-visible:outline-ring -m-1 inline-flex shrink-0 cursor-help rounded-sm p-1 focus-visible:outline-2"
                                  data-nav="lock"
                                  id={lockId}
                                  role="img"
                                  tabIndex={-1}
                                >
                                  <LockIcon
                                    aria-hidden
                                    className="text-muted-foreground size-3.5"
                                    weight="duotone"
                                  />
                                </span>
                              </TooltipWithContent>
                            ) : null}
                            {kind.label}
                          </span>
                          {kind.description ? (
                            <span className="text-muted-foreground leading-relaxed text-pretty wrap-anywhere @max-sm:sr-only">
                              {kind.description}
                            </span>
                          ) : null}
                        </div>
                        {kind.count === undefined ? null : (
                          <span
                            className={cn(
                              "tabular-nums transition-colors duration-200 motion-reduce:transition-none",
                              !isOn(value, kind.id) && "text-muted-foreground",
                            )}
                          >
                            {kind.count}
                          </span>
                        )}
                      </div>
                    </th>
                    {channels.map(channel => {
                      const mark = `${kind.id} ${channel.id}`;

                      return (
                        <td className={COLUMN} key={channel.id}>
                          <span className="flex min-h-11 items-center justify-center">
                            {offers(kind, channel.id) ? (
                              <Checkbox
                                aria-describedby={
                                  kind.locked ? lockId : undefined
                                }
                                aria-label={`${kind.label}, ${channel.label}`}
                                checked={
                                  value[kind.id]?.includes(channel.id) ?? false
                                }
                                className={cn(
                                  // Clears the column headings when an arrow key scrolls to it.
                                  "scroll-mt-44 scroll-mb-24",
                                  isReadOnly &&
                                    "cursor-not-allowed opacity-50 active:scale-100!",
                                )}
                                data-nav={channel.id}
                                onCheckedChange={() => {
                                  toggle(kind.id, channel.id);
                                }}
                                onFocus={() => {
                                  setActive(mark);
                                }}
                                onKeyDown={event => {
                                  if (event.key !== "Enter" || isReadOnly)
                                    return;
                                  event.preventDefault();
                                  toggle(kind.id, channel.id);
                                }}
                                readOnly={isReadOnly}
                                tabIndex={mark === tabStop ? 0 : -1}
                              />
                            ) : (
                              <>
                                <MinusIcon
                                  aria-hidden
                                  className="text-muted-foreground/40 size-4"
                                />
                                <span className="sr-only">
                                  {notAvailableLabel}
                                </span>
                              </>
                            )}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                  {/* Below the marks, so they stay under the pointer when it opens. The
                      description moves here where the columns leave it no room. */}
                  <tr
                    aria-hidden={kind.details ? undefined : true}
                    className="border-b"
                  >
                    <td className="p-0" colSpan={channels.length + 1}>
                      {kind.description ? (
                        <p
                          aria-hidden
                          className="text-muted-foreground -mt-1.5 px-4 pb-3 leading-relaxed @sm:hidden"
                        >
                          {kind.description}
                        </p>
                      ) : null}
                      <RevealPanel
                        className="overflow-y-clip"
                        id={`${id}-${kind.id}-details`}
                        open={Boolean(kind.details)}
                      >
                        <div
                          className={cn("px-4 pb-3", kind.icon && "@md:ps-15")}
                        >
                          {kind.details}
                        </div>
                      </RevealPanel>
                    </td>
                  </tr>
                </React.Fragment>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
};
