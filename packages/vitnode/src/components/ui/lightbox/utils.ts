export interface Point {
  x: number;
  y: number;
}

export interface Size {
  height: number;
  width: number;
}

/** Where an image sits on screen and how far it is zoomed and moved. */
export interface ZoomState extends Point {
  scale: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
/** What a double tap or double click zooms to. */
export const DOUBLE_TAP_ZOOM = 2.5;

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * The largest box with the image's aspect ratio that fits the viewport inside
 * `padding`, centred, and never larger than the image itself when its
 * `natural` size is known.
 */
export const fitZoomedRect = (
  aspectRatio: number,
  viewport: { height: number; padding: number; width: number },
  natural?: null | Size,
): Size & { left: number; top: number } => {
  const maxWidth = Math.min(
    viewport.width - viewport.padding * 2,
    natural?.width ?? Number.POSITIVE_INFINITY,
  );
  const maxHeight = Math.min(
    viewport.height - viewport.padding * 2,
    natural?.height ?? Number.POSITIVE_INFINITY,
  );
  const width = Math.min(maxWidth, maxHeight * aspectRatio);
  const height = width / aspectRatio;

  return {
    height,
    left: (viewport.width - width) / 2,
    top: (viewport.height - height) / 2,
    width,
  };
};

/**
 * How far a zoomed image may move from the centre on each axis: half of how
 * much it overflows the viewport, or nothing while it still fits.
 */
export const panBounds = (box: Size, viewport: Size, scale: number): Point => ({
  x: Math.max(0, (box.width * scale - viewport.width) / 2),
  y: Math.max(0, (box.height * scale - viewport.height) / 2),
});

/** `state` moved back inside the pan bounds of its scale. */
export const clampZoomState = (
  state: ZoomState,
  box: Size,
  viewport: Size,
): ZoomState => {
  const scale = clamp(state.scale, MIN_ZOOM, MAX_ZOOM);
  const bounds = panBounds(box, viewport, scale);

  return {
    scale,
    x: clamp(state.x, -bounds.x, bounds.x),
    y: clamp(state.y, -bounds.y, bounds.y),
  };
};

/**
 * Past a limit, movement follows the finger less and less, like a rubber band,
 * so the edge is felt without the image stopping dead.
 */
export const rubberBand = (
  value: number,
  limit: number,
  dimension: number,
  constant = 0.55,
): number => {
  const overshoot = Math.abs(value) - limit;
  if (overshoot <= 0 || dimension <= 0) return value;

  const eased = (1 - 1 / ((overshoot * constant) / dimension + 1)) * dimension;

  return Math.sign(value) * (limit + eased);
};

/**
 * Zooms to `scale` around `focal` (relative to the centre of the box at rest)
 * so the point under the finger or cursor stays where it is.
 */
export const zoomAround = (
  state: ZoomState,
  scale: number,
  focal: Point,
): ZoomState => {
  const ratio = scale / state.scale;

  return {
    scale,
    x: focal.x - (focal.x - state.x) * ratio,
    y: focal.y - (focal.y - state.y) * ratio,
  };
};

/**
 * The zoom factor of one wheel event: smooth for trackpad pinches (which
 * arrive as `ctrlKey` wheel events) and mouse wheels alike.
 */
export const wheelZoomFactor = ({
  ctrlKey,
  deltaMode,
  deltaY,
}: {
  ctrlKey: boolean;
  deltaMode: number;
  deltaY: number;
}): number => {
  const pixels = deltaMode === 1 ? deltaY * 16 : deltaY;

  return Math.exp(-clamp(pixels, -100, 100) * (ctrlKey ? 0.01 : 0.002));
};

const DECELERATION_RATE = 0.998;
const DISMISS_DISTANCE = 160;
const FADE_DISTANCE = DISMISS_DISTANCE * 3;
const MIN_DRAG_OPACITY = 0.2;

/** Where a released drag would come to rest, carried by its velocity (px/s). */
export const projectDragOffset = (offset: number, velocity: number) =>
  offset + ((velocity / 1000) * DECELERATION_RATE) / (1 - DECELERATION_RATE);

/** Whether a released drag of an unzoomed image should close the viewer. */
export const shouldDismissZoom = ({
  offset,
  velocity,
}: {
  offset: Point;
  velocity: Point;
}) =>
  Math.hypot(
    projectDragOffset(offset.x, velocity.x),
    projectDragOffset(offset.y, velocity.y),
  ) > DISMISS_DISTANCE;

/** The backdrop's opacity while an image is dragged away. */
export const dragBackdropOpacity = (offset: Point) =>
  Math.max(
    MIN_DRAG_OPACITY,
    1 - Math.hypot(offset.x, offset.y) / FADE_DISTANCE,
  );
