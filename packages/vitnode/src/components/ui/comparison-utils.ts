const KEY_STEP = 1;
const BIG_KEY_STEP = 10;
// Velocity (percent per second) times this gives the bend, in percent of the
// width. A fast swipe (~400%/s) reaches BEND_MAX.
const BEND_PER_VELOCITY = 0.01;
const BEND_MAX = 4;
const CUT_SEGMENTS = 8;

export const clampPosition = (value: number) =>
  Math.min(100, Math.max(0, value));

export const positionFromPointer = (
  clientX: number,
  rect: { left: number; width: number },
) =>
  rect.width ? clampPosition(((clientX - rect.left) / rect.width) * 100) : 50;

export const positionFromKey = (
  key: string,
  current: number,
  shiftKey: boolean,
): null | number => {
  const step = shiftKey ? BIG_KEY_STEP : KEY_STEP;

  switch (key) {
    case "ArrowDown":
    case "ArrowLeft":
      return clampPosition(current - step);
    case "ArrowRight":
    case "ArrowUp":
      return clampPosition(current + step);
    case "End":
      return 100;
    case "Home":
      return 0;
    case "PageDown":
      return clampPosition(current - BIG_KEY_STEP);
    case "PageUp":
      return clampPosition(current + BIG_KEY_STEP);
    default:
      return null;
  }
};

/** How far the divider's ends trail its middle at this velocity. */
export const bendFromVelocity = (velocity: number) =>
  Math.min(BEND_MAX, Math.max(-BEND_MAX, velocity * BEND_PER_VELOCITY));

/**
 * The divider as an SVG path in a 100×100 box: a curve through `position` at
 * mid-height whose ends lag `bend` percent behind.
 */
export const dividerPath = (position: number, bend: number) =>
  `M ${position - bend} 0 Q ${position + bend} 50 ${position - bend} 100`;

/**
 * The `clip-path` polygon of one side, cut along the same curve as
 * {@link dividerPath} (a parabola through `position` at mid-height).
 */
export const cutPolygon = (
  side: "left" | "right",
  position: number,
  bend: number,
) => {
  const cut = Array.from({ length: CUT_SEGMENTS + 1 }, (_, index) => {
    const t = index / CUT_SEGMENTS;
    const x = clampPosition(position - bend + 4 * bend * t * (1 - t));

    return `${x}% ${t * 100}%`;
  });

  return side === "left"
    ? `polygon(0% 0%, ${cut.join(", ")}, 0% 100%)`
    : `polygon(${cut.join(", ")}, 100% 100%, 100% 0%)`;
};
