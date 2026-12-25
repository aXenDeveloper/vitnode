import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { PanelSide } from "@/contract/values";

export const PANEL_MIN_WIDTH = 280;
export const PANEL_MAX_WIDTH = 560;
const KEY_STEP = 16;

const clamp = (width: number): number =>
  Math.round(Math.min(PANEL_MAX_WIDTH, Math.max(PANEL_MIN_WIDTH, width)));

/**
 * The panel's inner edge. Drag it, or focus it and use the arrow keys, Home and
 * End. `onCommit` gets the width once a drag ends or a key is pressed.
 */
export const ResizeHandle = ({
  onCommit,
  onResize,
  side,
  width,
}: {
  onCommit: (width: number) => void;
  onResize: (width: number) => void;
  side: PanelSide;
  width: number;
}) => {
  const t = useTranslations("@vitnode/chats.global");
  const dragged = React.useRef<null | number>(null);

  const widthAt = (clientX: number): number =>
    clamp(side === "left" ? clientX : window.innerWidth - clientX);

  const finish = () => {
    if (dragged.current !== null) onCommit(dragged.current);
    dragged.current = null;
  };

  const keyTarget = (key: string): null | number => {
    // Arrow keys move the edge itself, so the wider way depends on the side.
    const outwards = side === "left" ? "ArrowRight" : "ArrowLeft";
    const inwards = side === "left" ? "ArrowLeft" : "ArrowRight";
    if (key === outwards) return clamp(width + KEY_STEP);
    if (key === inwards) return clamp(width - KEY_STEP);
    if (key === "Home") return PANEL_MIN_WIDTH;
    if (key === "End") return PANEL_MAX_WIDTH;

    return null;
  };

  return (
    <div
      aria-label={t("resize")}
      aria-orientation="vertical"
      aria-valuemax={PANEL_MAX_WIDTH}
      aria-valuemin={PANEL_MIN_WIDTH}
      aria-valuenow={width}
      aria-valuetext={t("resize_value", { width })}
      className={cn(
        "group absolute inset-y-0 z-1 w-3 cursor-col-resize touch-none outline-none",
        side === "left" ? "-right-1.5" : "-left-1.5",
      )}
      onKeyDown={event => {
        const next = keyTarget(event.key);
        if (next === null) return;
        event.preventDefault();
        onResize(next);
        onCommit(next);
      }}
      onPointerCancel={finish}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        dragged.current = width;
      }}
      onPointerMove={event => {
        if (dragged.current === null) return;
        dragged.current = widthAt(event.clientX);
        onResize(dragged.current);
      }}
      onPointerUp={finish}
      role="separator"
      tabIndex={0}
    >
      <span
        aria-hidden="true"
        className="group-hover:bg-border group-focus-visible:bg-ring absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-transparent transition-colors duration-150 motion-reduce:transition-none"
      />
    </div>
  );
};
