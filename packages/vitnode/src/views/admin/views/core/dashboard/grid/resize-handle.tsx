import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { DashboardWidgetView } from "../widgets/types";
import type { Columns } from "./geometry";
import type { DashboardLayoutAction } from "./layout-reducer";
import type { WidgetSize } from "./resize";

import { useDashboardBoard } from "./board-context";
import { minimum, widthOf, pairFor } from "./geometry";
import { resizeTarget, stepSize } from "./resize";
import { rowsHeightRem } from "./span-classes";

export const SPAN_LABELS = {
  1: "size.small",
  2: "size.medium",
  3: "size.large",
} as const;

type Resize = Extract<DashboardLayoutAction, { type: "resize" }>;

export const useResize = (widget: DashboardWidgetView) => {
  const { placed, dispatch } = useDashboardBoard();
  const index = placed.indexOf(widget);
  const pair = pairFor(placed, index);
  const previous =
    index > 0 && pairFor(placed, index - 1) ? placed[index - 1] : undefined;
  const neighbor = pair ?? previous;
  const resize = (change: Omit<Resize, "id" | "type">) => {
    const other =
      change.columns && change.columns !== 12
        ? ((12 - change.columns) as Columns)
        : undefined;
    dispatch({
      type: "resize",
      id: widget.instanceId,
      ...change,
      ...(neighbor && other && other >= minimum(neighbor.minSpan)
        ? { sibling: { id: neighbor.instanceId, columns: other } }
        : {}),
    });
  };
  return { resize, pair, neighbor };
};

export const ResizeHandle = ({
  widget,
  onResizingChange,
}: {
  widget: DashboardWidgetView;
  onResizingChange: (active: boolean) => void;
}) => {
  const t = useTranslations("admin.dashboard.widgets");
  const { pair, neighbor, resize } = useResize(widget);
  const [resizing, setResizing] = React.useState(false);
  const hint = React.useId();
  const width = widthOf(widget);
  const canBalance = pair && widget.minSpan === 1 && pair.minSpan === 1;

  const start = (
    event: React.PointerEvent<HTMLButtonElement>,
    axis: "both" | "width" | "height",
  ) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.stopPropagation();
    const handle = event.currentTarget;
    const grid = handle.closest<HTMLElement>(
      "[data-dashboard-widget]",
    )?.parentElement;
    if (!grid) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    const style = getComputedStyle(grid);
    const gap = parseFloat(style.columnGap) || 0;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const metrics = {
      columns: style.gridTemplateColumns.split(" ").length,
      gap,
      track: (grid.clientWidth + gap) / 12 - gap,
      rowHeights: {
        1: rowsHeightRem[1] * rem,
        2: rowsHeightRem[2] * rem,
        3: rowsHeightRem[3] * rem,
      },
    };
    const origin = { x: event.clientX, y: event.clientY };
    const rtl = style.direction === "rtl";
    const gesture = Symbol();
    const startSize: WidgetSize = { columns: width, rows: widget.rows };
    let last = startSize;
    const move = (pointer: PointerEvent) => {
      const next = resizeTarget({
        start: startSize,
        dx:
          axis === "height" ? 0 : (pointer.clientX - origin.x) * (rtl ? -1 : 1),
        dy: axis === "width" ? 0 : pointer.clientY - origin.y,
        metrics,
        minSpan: widget.minSpan,
        maxColumns: pair && axis === "width" ? 12 - minimum(pair.minSpan) : 12,
      });
      if (next.columns === last.columns && next.rows === last.rows) return;
      last = next;
      resize({ ...next, gesture });
    };
    const end = (pointer: PointerEvent) => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("lostpointercapture", end);
      handle.removeEventListener("pointercancel", end);
      handle.removeEventListener("pointerup", end);
      if (pointer.type === "pointercancel") resize({ ...startSize, gesture });
      setResizing(false);
      onResizingChange(false);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointercancel", end);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("lostpointercapture", end);
    setResizing(true);
    onResizingChange(true);
  };
  const keyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const next = stepSize({
      key: event.key,
      rtl: getComputedStyle(event.currentTarget).direction === "rtl",
      minSpan: widget.minSpan,
      size: { columns: width, rows: widget.rows },
    });
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    resize(next);
  };
  const label = t("resize.size", { rows: widget.rows, width: `${width}/12` });
  return (
    <>
      {(!neighbor || pair) && (
        <button
          type="button"
          aria-hidden
          tabIndex={-1}
          title={canBalance ? t("layout.balance") : label}
          onDoubleClick={() => {
            if (canBalance) resize({ columns: 6 });
          }}
          onPointerDown={event => start(event, "width")}
          className={cn(
            "group/edge focus-visible:ring-ring absolute inset-y-1/4 -end-2 z-10 hidden w-5 cursor-ew-resize touch-none items-center justify-center rounded-full focus-visible:ring-2 @2xl/board:flex",
            pair && "-end-4.5",
          )}
        >
          <span
            className={cn(
              "group-hover/edge:bg-primary h-9 w-1 rounded-full transition-colors",
              pair ? "bg-primary" : "bg-muted-foreground/60",
            )}
          />
        </button>
      )}
      <button
        type="button"
        aria-hidden
        tabIndex={-1}
        onPointerDown={event => start(event, "height")}
        className="group/edge absolute inset-x-1/4 -bottom-2 z-10 flex h-5 cursor-ns-resize touch-none items-center justify-center rounded-full"
      >
        <span className="bg-muted-foreground/60 group-hover/edge:bg-primary group-focus-visible/edge:bg-primary h-1 w-9 rounded-full transition-colors" />
      </button>
      <button
        aria-describedby={hint}
        aria-label={t("resize.handle", { title: widget.title })}
        onKeyDown={keyDown}
        title={label}
        type="button"
        onPointerDown={event => start(event, "both")}
        className="group/resize focus-visible:ring-ring absolute end-1 bottom-1 z-10 flex size-7 cursor-nwse-resize touch-none items-end justify-end rounded-ee-xl p-1.5 outline-none before:absolute before:-inset-1.5 focus-visible:ring-2 rtl:cursor-nesw-resize"
      >
        <span
          aria-hidden
          className="border-muted-foreground/60 group-hover/resize:border-primary size-3 rounded-ee-md border-e-2 border-b-2"
        />
      </button>
      <span className="sr-only" id={hint}>
        {t("resize.hint")}
      </span>
      <span
        aria-live="polite"
        className={
          resizing
            ? "bg-primary text-primary-foreground pointer-events-none absolute end-4 bottom-5 z-20 rounded-md px-2 py-1 text-sm shadow-sm"
            : "sr-only"
        }
      >
        {label}
      </span>
    </>
  );
};
