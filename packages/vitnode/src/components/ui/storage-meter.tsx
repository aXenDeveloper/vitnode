import { HardDrivesIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { cn } from "cn";
import React from "react";

import { GlidingStepText } from "@/components/step-transition";

import { Badge } from "./badge";
import { Button } from "./button";
import { FadeSwap } from "./fade-swap";
import { MeterBar } from "./meter-bar";
import { SlidingNumber } from "./sliding-number";

/** One kind of stored content, such as images or the trash. */
export interface StorageCategory {
  bytes: number;
  /** Shows the clear button while managing. Needs onClear and labels.clear. */
  clearable?: boolean;
  /** Second line while managing, such as a file count. */
  detail?: string;
  id: string;
  label: string;
}

/** Text for the clear buttons that appear while managing. */
export interface StorageClearLabels {
  /** Short button text, such as "Empty". */
  action: string;
  /** Accessible button name with the category and its size. */
  actionFor: (category: string, size: string) => string;
  /** Replaces the category's detail once it is empty. */
  done: string;
  /** Announced after the space is free. */
  freed: (size: string) => string;
}

/** Localized text. Sizes and percentages come in as rolling numbers. */
export interface StorageMeterLabels {
  almostFull: string;
  clear?: StorageClearLabels;
  free: (size: React.ReactElement) => React.ReactElement;
  full: string;
  /** Follows the used amount, such as "of 5 GB". */
  of: (limit: string) => string;
  percentUsed: (percent: React.ReactElement) => React.ReactElement;
  /** Follows the used amount when there is no quota. */
  used: string;
}

export interface StorageMeterProps {
  /** Splits the bar and lists each size. They should add up to usedBytes. */
  categories?: readonly StorageCategory[];
  className?: string;
  /** Keep the label for screen readers only, when a card title already shows it. */
  hideLabel?: boolean;
  label: string;
  labels: StorageMeterLabels;
  /** Omit for an account without a known quota. */
  limitBytes?: null | number;
  /** Opens the category details and clear buttons. */
  managing?: boolean;
  /** Clear this category, then pass its new size back in categories. */
  onClear?: (id: string) => void;
  usedBytes: number;
}

const ALMOST_FULL_SHARE = 0.9;
const TINTS = [100, 80, 64, 52, 42, 34];

const tint = (index: number) =>
  `color-mix(in oklab, var(--primary) ${TINTS[Math.min(index, TINTS.length - 1)]}%, transparent)`;

const clean = (bytes: number) =>
  Number.isFinite(bytes) ? Math.max(0, bytes) : 0;

const RollingBytes = ({
  bytes,
  className,
}: {
  bytes: number;
  className?: string;
}) => {
  const [amount, unit] = formatBytes(bytes).split(" ");
  const [lastUnit, setLastUnit] = React.useState(unit);
  if (bytes > 0 && unit !== lastUnit) setLastUnit(unit);

  return (
    <bdi className="inline-flex items-baseline whitespace-pre">
      <SlidingNumber className={className} value={Number(amount)} />
      {/* Emptied content keeps its unit: 2.7 GB rolls to 0 GB, not to 0 B. */}
      <span className={className}> {bytes > 0 ? unit : lastUnit}</span>
    </bdi>
  );
};

const CategoryRow = ({
  category,
  color,
  labels,
  managing,
  onClear,
  share,
}: {
  category: StorageCategory;
  color: string;
  labels?: StorageClearLabels;
  managing: boolean;
  onClear?: () => void;
  share: number;
}) => {
  const isCleared = category.clearable === true && category.bytes <= 0;
  const detail = isCleared ? (labels?.done ?? "") : (category.detail ?? "");
  const canClear =
    managing && category.clearable === true && !isCleared && !!onClear;

  return (
    <li className="flex min-h-7 items-center">
      <span
        aria-hidden
        className="me-2.5 size-2 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />
      <div className="me-3 min-w-0 flex-1">
        <span className="block leading-5">{category.label}</span>
        {detail ? (
          <div
            className={cn(
              "ease-fluid grid transition-[grid-template-rows,opacity] motion-reduce:transition-none",
              managing
                ? "grid-rows-[1fr] duration-200"
                : "grid-rows-[0fr] opacity-0 duration-150",
            )}
            inert={!managing}
          >
            <div className="text-muted-foreground min-h-0 overflow-hidden text-xs leading-4">
              <GlidingStepText>{detail}</GlidingStepText>
            </div>
          </div>
        ) : null}
      </div>
      <RollingBytes bytes={category.bytes} />
      <span
        className={cn(
          "text-muted-foreground ease-fluid w-11 shrink-0 text-end transition-[width,opacity] duration-200 motion-reduce:transition-none",
          // Narrow cards need the room for the button and the detail.
          managing && "@max-xs/storage:w-0 @max-xs/storage:opacity-0",
        )}
      >
        <SlidingNumber value={Math.round(share * 100)} />%
      </span>
      {category.clearable && labels && onClear ? (
        <div
          className={cn(
            "ease-fluid grid shrink-0 transition-[grid-template-columns,opacity] motion-reduce:transition-none",
            canClear
              ? "grid-cols-[1fr] duration-200"
              : "grid-cols-[0fr] opacity-0 duration-150",
          )}
          inert={!canClear}
        >
          {/* Vertical room for the touch target, which the clipping would cut. */}
          <div className="-my-3 min-w-0 overflow-hidden">
            <div className="w-max py-2 ps-3">
              <Button
                aria-label={labels.actionFor(
                  category.label,
                  formatBytes(category.bytes),
                )}
                className="focus-visible:-outline-offset-2 @max-xs/storage:size-8 @max-xs/storage:px-0 pointer-coarse:@max-xs/storage:after:-start-3"
                onClick={onClear}
                size="sm"
                variant="outline"
              >
                <TrashIcon aria-hidden weight="duotone" />
                <span className="@max-xs/storage:sr-only">{labels.action}</span>
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </li>
  );
};

/**
 * How full an account is, with an optional split by category. Only the bar is
 * capped when a quota is lowered below the usage. It draws no surface, so put
 * it in a Card.
 * @example
 * <StorageMeter label="My files" labels={labels} limitBytes={limit} usedBytes={used} />
 */
export const StorageMeter = ({
  categories,
  className,
  hideLabel = false,
  label,
  labels,
  limitBytes,
  managing = false,
  onClear,
  usedBytes,
}: StorageMeterProps) => {
  const listRef = React.useRef<HTMLUListElement>(null);
  const [pressed, setPressed] = React.useState<null | {
    bytes: number;
    id: string;
  }>(null);
  const used = clean(usedBytes);
  const limit =
    typeof limitBytes === "number" &&
    Number.isFinite(limitBytes) &&
    limitBytes > 0
      ? limitBytes
      : null;
  const share = limit ? used / limit : 0;
  const isFull = share >= 1;
  const isAlmostFull = !isFull && share >= ALMOST_FULL_SHARE;

  const items = (categories ?? []).map((category, index) => ({
    ...category,
    bytes: clean(category.bytes),
    color: tint(index),
  }));
  const listed = items.reduce((sum, item) => sum + item.bytes, 0);
  const segments = [
    ...items.map(({ bytes, color, id }) => ({ color, id, value: bytes })),
    {
      color: items.length
        ? "var(--chart-3)"
        : isFull
          ? "var(--destructive)"
          : isAlmostFull
            ? "var(--warn)"
            : "var(--primary)",
      id: "rest",
      value: Math.max(0, used - listed),
    },
  ];

  const isFreed =
    pressed !== null &&
    items.some(item => item.id === pressed.id && item.bytes === 0);
  const freedId = isFreed ? pressed.id : null;

  // The pressed button is gone, so keep the keyboard in the list.
  React.useLayoutEffect(() => {
    const list = listRef.current;
    const active = document.activeElement;
    if (freedId === null || !list) return;
    if (active === document.body || list.contains(active)) {
      list.focus({ preventScroll: true });
    }
  }, [freedId]);

  return (
    <div
      className={cn(
        "@container/storage flex w-full min-w-0 flex-col gap-3 text-sm wrap-anywhere tabular-nums",
        className,
      )}
      data-slot="storage-meter"
    >
      <div className="flex flex-col gap-1">
        <span
          className={
            hideLabel ? "sr-only" : "inline-flex items-center gap-2 font-medium"
          }
        >
          {!hideLabel && (
            <HardDrivesIcon
              aria-hidden
              className="size-4 shrink-0"
              weight="duotone"
            />
          )}
          {label}
        </span>
        <div className="flex flex-wrap items-baseline gap-x-1.5">
          <RollingBytes
            bytes={used}
            className={cn(
              "ease-fluid text-2xl leading-8 font-semibold tracking-tight transition-colors duration-200 motion-reduce:transition-none",
              isFull && "text-destructive",
            )}
          />
          <span className="text-muted-foreground">
            {limit ? labels.of(formatBytes(limit)) : labels.used}
          </span>
        </div>
      </div>
      {limit ? (
        <>
          <MeterBar
            aria-label={label}
            aria-valuemax={limit}
            aria-valuemin={0}
            aria-valuenow={Math.min(used, limit)}
            aria-valuetext={`${formatBytes(used)} / ${formatBytes(limit)}`}
            limit={limit}
            role="meter"
            segments={segments}
          />
          <div className="text-muted-foreground flex min-h-5 items-center justify-between gap-3">
            <span className="inline-flex items-baseline whitespace-pre">
              {labels.free(<RollingBytes bytes={Math.max(0, limit - used)} />)}
            </span>
            <FadeSwap
              className="shrink-0 justify-items-end"
              swapKey={isFull ? "full" : isAlmostFull ? "almost" : "used"}
            >
              {isFull || isAlmostFull ? (
                <Badge dot={false} variant={isFull ? "destructive" : "warning"}>
                  {isFull ? labels.full : labels.almostFull}
                </Badge>
              ) : (
                <span className="inline-flex items-baseline whitespace-pre">
                  {labels.percentUsed(
                    <span className="inline-flex items-baseline">
                      <SlidingNumber value={Math.floor(share * 100)} />%
                    </span>,
                  )}
                </span>
              )}
            </FadeSwap>
          </div>
        </>
      ) : items.length ? (
        <MeterBar aria-hidden limit={null} segments={segments} />
      ) : null}
      {items.length ? (
        <ul
          className="flex flex-col gap-1.5 outline-none"
          ref={listRef}
          tabIndex={-1}
        >
          {items.map(({ color, ...item }) => (
            <CategoryRow
              category={item}
              color={color}
              key={item.id}
              labels={labels.clear}
              managing={managing}
              onClear={
                onClear &&
                (() => {
                  setPressed({ bytes: item.bytes, id: item.id });
                  onClear(item.id);
                })
              }
              share={used ? item.bytes / used : 0}
            />
          ))}
        </ul>
      ) : null}
      {labels.clear ? (
        <span className="sr-only" role="status">
          {isFreed ? labels.clear.freed(formatBytes(pressed.bytes)) : ""}
        </span>
      ) : null}
    </div>
  );
};
