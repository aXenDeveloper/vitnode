import { useRef } from "react";
import { useTranslations } from "use-intl";

import type { BlockAreaLayout } from "../../blocks/types";

import { areaRatio } from "../properties/area-layout";

type Split = NonNullable<BlockAreaLayout["split"]>;

export const AreaDivider = ({
  controls,
  gap,
  onCommit,
  onPreview,
  split,
}: {
  controls: string;
  gap: number;
  onCommit: (value: Split) => void;
  onPreview: (value: null | Split) => void;
  split: Split;
}) => {
  const t = useTranslations("core.editor.area");
  const pending = useRef<null | Split>(null);

  return (
    <div
      aria-controls={controls}
      aria-label={t("split_handle")}
      aria-orientation="vertical"
      aria-valuemax={8}
      aria-valuemin={4}
      aria-valuenow={split}
      aria-valuetext={areaRatio(split)}
      className="focus-visible:ring-ring group absolute top-1/2 z-10 hidden h-14 w-5 -translate-x-1/2 -translate-y-1/2 cursor-col-resize touch-none items-center justify-center rounded-md outline-none select-none focus-visible:ring-2 @xl/vn-area:flex rtl:translate-x-1/2 pointer-coarse:w-11"
      onDoubleClick={() => onCommit(6)}
      onKeyDown={event => {
        const forward =
          getComputedStyle(event.currentTarget).direction === "rtl"
            ? "ArrowLeft"
            : "ArrowRight";
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          onCommit(
            event.key === forward ? (split === 4 ? 6 : 8) : split === 8 ? 6 : 4,
          );
        } else if (event.key === "Home" || event.key === "End") {
          event.preventDefault();
          onCommit(event.key === "Home" ? 4 : 8);
        } else if (event.key === "Escape") {
          pending.current = null;
          onPreview(null);
        }
      }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pending.current = split;
      }}
      onPointerMove={event => {
        if (
          pending.current === null ||
          !event.currentTarget.hasPointerCapture(event.pointerId)
        )
          return;
        const grid = event.currentTarget.parentElement;
        if (!grid) return;
        const bounds = grid.getBoundingClientRect();
        const offset =
          getComputedStyle(grid).direction === "rtl"
            ? bounds.right - event.clientX
            : event.clientX - bounds.left;
        const units = (12 * (offset - gap / 2)) / (bounds.width - gap);
        const next = units < 5 ? 4 : units > 7 ? 8 : 6;
        if (next !== pending.current) {
          pending.current = next;
          onPreview(next);
        }
      }}
      onPointerUp={event => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        if (pending.current !== null) onCommit(pending.current);
        pending.current = null;
        onPreview(null);
      }}
      onLostPointerCapture={() => {
        pending.current = null;
        onPreview(null);
      }}
      role="separator"
      style={{
        insetInlineStart: `calc((100% - ${gap}px) * ${split / 12} + ${gap / 2}px)`,
      }}
      tabIndex={0}
      title={t("split_hint")}
    >
      <span
        aria-hidden
        className="bg-popover text-popover-foreground ring-border pointer-events-none absolute bottom-full translate-y-1 rounded-md px-2 py-1 text-xs tabular-nums opacity-0 shadow-sm ring-1 transition-[opacity,translate] duration-150 ease-out group-focus-visible:translate-y-0 group-focus-visible:opacity-100 group-active:translate-y-0 group-active:opacity-100 motion-reduce:transition-none"
      >
        {areaRatio(split)}
      </span>
      <span className="bg-primary ring-card h-9 w-1.5 rounded-full ring-2 transition-transform duration-150 ease-out motion-safe:group-hover:scale-y-125 motion-safe:group-active:scale-y-125 motion-reduce:transition-none" />
    </div>
  );
};
