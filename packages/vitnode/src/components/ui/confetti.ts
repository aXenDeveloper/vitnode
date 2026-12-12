/** Where a burst starts: an element's centre, or a point in viewport pixels. */
export type ConfettiOrigin = Element | { x: number; y: number };

export interface ConfettiOptions {
  /**
   * Launch direction in degrees: `90` is straight up, `0` is right, `180` is
   * left. Defaults to `90`.
   */
  angle?: number;
  /**
   * Any CSS colors, `var(--…)` included. Defaults to the theme's primary,
   * success, warn, destructive and `--chart-2` colors.
   */
  colors?: string[];
  /** How many pieces to launch. Defaults to `80`. */
  count?: number;
  /**
   * Where the burst starts. An element launches from its centre, so pass
   * `event.currentTarget` from a click. Defaults to the viewport centre.
   */
  origin?: ConfettiOrigin;
  /** Launch speed multiplier: `0.5` for a puff, `1.5` for a big pop. Defaults to `1`. */
  power?: number;
  /** Width of the fan around `angle`, in degrees. Defaults to `70`. */
  spread?: number;
}

interface Piece {
  bornAt: number;
  color: string;
  lifetime: number;
  rotation: number;
  round: boolean;
  size: number;
  spin: number;
  tilt: number;
  tiltSpeed: number;
  vx: number;
  vy: number;
  x: number;
  y: number;
}

const THEME_COLORS = [
  "--primary",
  "--success",
  "--warn",
  "--destructive",
  "--chart-2",
];
const FALLBACK_COLORS = ["#3b6fd8", "#2e8b57", "#e5a50a", "#d6453d", "#f29e4c"];

// Physics in px per 60fps frame, scaled by real elapsed time so a 120Hz
// screen doesn't play the burst at double speed.
const GRAVITY = 0.25;
const DRAG = 0.93;
const FADE_MS = 500;
const STAGGER_MS = 60;
const MAX_PIXEL_RATIO = 2;

let canvas: HTMLCanvasElement | null = null;
let context: CanvasRenderingContext2D | null = null;
let pieces: Piece[] = [];
let frame = 0;
let lastTick = 0;
let waiting: (() => void)[] = [];

const random = (min: number, max: number) => min + Math.random() * (max - min);

const resolveColor = (color: string, probe: HTMLElement) => {
  if (!color.includes("var(")) return color;
  probe.style.color = color;

  return getComputedStyle(probe).color;
};

const themeColors = () => {
  const root = getComputedStyle(document.documentElement);
  const colors = THEME_COLORS.map(name =>
    root.getPropertyValue(name).trim(),
  ).filter(Boolean);

  return colors.length > 0 ? colors : FALLBACK_COLORS;
};

const resolveColors = (colors: string[] | undefined) => {
  if (!colors?.length) return themeColors();
  if (!colors.some(color => color.includes("var("))) return colors;

  const probe = document.createElement("span");
  probe.hidden = true;
  document.body.append(probe);
  const resolved = colors.map(color => resolveColor(color, probe));
  probe.remove();

  return resolved;
};

const resolveOrigin = (origin: ConfettiOrigin | undefined) => {
  if (!origin) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  if (!(origin instanceof Element)) return origin;

  const rect = origin.getBoundingClientRect();

  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
};

const fitCanvas = () => {
  if (!canvas || !context) return;
  const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  canvas.width = Math.round(window.innerWidth * ratio);
  canvas.height = Math.round(window.innerHeight * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
};

const mountCanvas = () => {
  if (canvas) return context;

  canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.slot = "confetti";
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: "100%",
    height: "100%",
    pointerEvents: "none",
    zIndex: "100",
  });
  context = canvas.getContext("2d");
  document.body.append(canvas);
  fitCanvas();
  window.addEventListener("resize", fitCanvas);

  return context;
};

const unmountCanvas = () => {
  window.removeEventListener("resize", fitCanvas);
  canvas?.remove();
  canvas = null;
  context = null;
  frame = 0;
  for (const resolve of waiting) resolve();
  waiting = [];
};

const drawPiece = (
  ctx: CanvasRenderingContext2D,
  piece: Piece,
  now: number,
) => {
  const age = now - piece.bornAt;
  const fadeStart = piece.lifetime - FADE_MS;
  ctx.globalAlpha = age > fadeStart ? 1 - (age - fadeStart) / FADE_MS : 1;
  ctx.fillStyle = piece.color;
  ctx.save();
  ctx.translate(piece.x, piece.y);
  ctx.rotate(piece.rotation);
  // Squashing one axis by the tilt fakes paper flipping over in 3D.
  ctx.scale(1, Math.cos(piece.tilt));

  if (piece.round) {
    ctx.beginPath();
    ctx.arc(0, 0, piece.size / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
  }
  ctx.restore();
};

const tick = (now: number) => {
  const ctx = context;
  if (!ctx) return;

  const step = Math.min((now - lastTick) / (1000 / 60), 3);
  lastTick = now;
  const drag = DRAG ** step;

  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  pieces = pieces.filter(piece => now - piece.bornAt < piece.lifetime);

  for (const piece of pieces) {
    if (now < piece.bornAt) continue;

    piece.vx *= drag;
    piece.vy = piece.vy * drag + GRAVITY * step;
    piece.x += piece.vx * step;
    piece.y += piece.vy * step;
    piece.rotation += piece.spin * step;
    piece.tilt += piece.tiltSpeed * step;
    drawPiece(ctx, piece, now);
  }

  if (pieces.length === 0) {
    unmountCanvas();

    return;
  }

  frame = requestAnimationFrame(tick);
};

/**
 * Fires a burst of confetti, like calling a toast: no provider, hook or
 * element to mount. Pieces draw on one shared full-screen canvas that is added
 * on the first burst and removed when the last piece has fallen, so bursts can
 * overlap freely.
 *
 * Browser only. On the server, or when the user prefers reduced motion, nothing
 * is drawn and the promise resolves at once.
 *
 * @returns A promise that resolves when every piece on screen has gone.
 *
 * @example
 * ```tsx
 * import { confetti } from "@vitnode/core/components/ui/confetti";
 *
 * <Button onClick={event => void confetti({ origin: event.currentTarget })}>
 *   <PartyPopper aria-hidden />
 *   Celebrate
 * </Button>
 * ```
 */
export const confetti = async ({
  angle = 90,
  colors,
  count = 80,
  origin,
  power = 1,
  spread = 70,
}: ConfettiOptions = {}): Promise<void> => {
  if (
    typeof window === "undefined" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    count <= 0
  ) {
    return;
  }

  const ctx = mountCanvas();
  if (!ctx) {
    unmountCanvas();

    return;
  }

  const start = resolveOrigin(origin);
  const palette = resolveColors(colors);
  const now = performance.now();

  for (let index = 0; index < count; index++) {
    // Canvas y grows downwards, so "up" is a negative sine.
    const direction =
      ((angle + random(-spread / 2, spread / 2)) * Math.PI) / 180;
    const speed = random(10, 19) * power;

    pieces.push({
      bornAt: now + random(0, STAGGER_MS),
      color: palette[index % palette.length] ?? FALLBACK_COLORS[0],
      lifetime: random(2200, 3200),
      rotation: random(0, Math.PI * 2),
      round: Math.random() < 0.25,
      size: random(7, 12),
      spin: random(-0.2, 0.2),
      tilt: random(0, Math.PI * 2),
      tiltSpeed: random(0.08, 0.25),
      vx: Math.cos(direction) * speed,
      vy: -Math.sin(direction) * speed,
      x: start.x,
      y: start.y,
    });
  }

  if (!frame) {
    lastTick = now;
    frame = requestAnimationFrame(tick);
  }

  await new Promise<void>(resolve => {
    waiting.push(resolve);
  });
};
