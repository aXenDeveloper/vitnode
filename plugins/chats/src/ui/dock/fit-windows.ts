import type { DockState, DockWindow } from "@/client/dock-store";

export const WINDOW_WIDTH = 360;
export const WINDOW_GAP = 12;
export const RAIL_WIDTH = 72;
const EDGE = 16;
const MAX_SHOWN = 3;

/** How many windows stand side by side in the width that is left for them. */
export const windowCapacity = (width: number, hasRail: boolean): number => {
  const free = width - EDGE * 2 - (hasRail ? RAIL_WIDTH : 0);
  const count = Math.floor((free + WINDOW_GAP) / (WINDOW_WIDTH + WINDOW_GAP));

  return Math.min(MAX_SHOWN, Math.max(1, count));
};

/**
 * Splits the dock into windows on screen and the ones shown as a picture only:
 * those the member minimized and those there is no room for. The window used
 * last always keeps its place.
 */
export const fitWindows = (
  { activeKey, windows }: Pick<DockState, "activeKey" | "windows">,
  width: number,
): { folded: readonly DockWindow[]; shown: readonly DockWindow[] } => {
  const open = windows.filter(item => !item.isMinimized);
  const isFitting =
    open.length === windows.length &&
    open.length <= windowCapacity(width, false);
  const capacity = isFitting ? open.length : windowCapacity(width, true);
  const keys = new Set(
    [
      ...open.filter(item => item.key === activeKey),
      ...open.filter(item => item.key !== activeKey),
    ]
      .slice(0, capacity)
      .map(item => item.key),
  );

  return {
    folded: windows.filter(item => !keys.has(item.key)),
    shown: windows.filter(item => keys.has(item.key)),
  };
};
