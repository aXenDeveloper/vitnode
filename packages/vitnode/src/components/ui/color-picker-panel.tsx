import { EyedropperIcon, XIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import {
  AnimatePresence,
  type MotionValue,
  type Transition,
  useAnimate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  useVelocity,
} from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { SHAKE_KEYFRAMES, SHAKE_TRANSITION } from "@/lib/motion";

import { ActionSwapText } from "./action-swap";
import { Button } from "./button";
import {
  clamp,
  type ColorFormat,
  colorToHsv,
  FALLBACK_HSV,
  formatColor,
  hslToRgb,
  type Hsv,
  hsvToHex,
  hsvToRgb,
  normalizeHexDraft,
  parseColorInput,
  type Rgb,
  rgbToHex,
  rgbToHsl,
} from "./color-picker-utils";
import { ColorPresetPicker } from "./color-preset-picker";
import { CopyButton } from "./copy-button";
import { Input } from "./input";

const PRESS_SPRING = { stiffness: 500, damping: 30, mass: 0.6 };
const GLIDE_SPRING = { stiffness: 700, damping: 50, mass: 0.5 };
const PRESS: Transition = { type: "spring", ...PRESS_SPRING };
const LOUPE_ENTER: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 24,
  mass: 0.6,
};
const LOUPE_EXIT: Transition = { duration: 0.12, ease: [0.16, 1, 0.3, 1] };
const SECTION_SPRING: Transition = {
  type: "spring",
  stiffness: 360,
  damping: 32,
  mass: 0.6,
};

// The thumb is 18px wide; tracks inset their rail by half of it, so the thumb
// never pokes out of the rounded ends.
const RAIL_INSET = 9;

const THUMB_SHADOW =
  "shadow-[0_0_0_1px_rgb(0_0_0/0.12),0_2px_6px_rgb(0_0_0/0.25)]";

const FORMATS: ColorFormat[] = ["hex", "rgb", "hsl"];

type EyeDropperApi = new () => { open: () => Promise<{ sRGBHex: string }> };

const subscribeNever = () => () => {};

/**
 * The browser's EyeDropper, or `undefined` on the server and during hydration,
 * so the server markup and the first client render match.
 */
const useEyeDropper = () =>
  React.useSyncExternalStore(
    subscribeNever,
    () => (window as Window & { EyeDropper?: EyeDropperApi }).EyeDropper,
    () => undefined,
  );

/**
 * Pointer dragging on a track: captures the pointer, reports the position as
 * fractions of the track (minus `inset` px on the x axis) and says whether a
 * drag is running, for the thumb's loupe.
 */
const useTrackDrag = ({
  inset = 0,
  onMove,
  onStart,
}: {
  inset?: number;
  onMove: (x: number, y: number) => void;
  onStart: () => void;
}) => {
  const [dragging, setDragging] = React.useState(false);

  const move = (event: React.PointerEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    onMove(
      clamp((event.clientX - rect.left - inset) / (rect.width - inset * 2)),
      clamp((event.clientY - rect.top) / rect.height),
    );
  };

  const stop = () => {
    setDragging(false);
  };

  return {
    dragging,
    handlers: {
      onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
        if (event.button !== 0) return;
        // Keeps focus on the thumb instead of the track, for the arrow keys.
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        onStart();
        setDragging(true);
        move(event);
      },
      onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event);
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      onLostPointerCapture: stop,
    },
  };
};

/**
 * The 18px ring that sits on a track. It glides to new positions, shrinks
 * while dragged and lifts a teardrop loupe with the picked color above the
 * finger, tilted by how fast the thumb moves.
 */
const ColorThumb = ({
  className,
  color,
  dragging,
  loupeColor,
  reducedMotion,
  x,
  y,
  ...props
}: Pick<
  React.ComponentProps<"span">,
  | "aria-label"
  | "aria-valuemax"
  | "aria-valuemin"
  | "aria-valuenow"
  | "aria-valuetext"
  | "className"
  | "onKeyDown"
  | "ref"
  | "role"
> & {
  color: string;
  dragging: boolean;
  loupeColor: string;
  reducedMotion: boolean;
  x: MotionValue<number>;
  y: MotionValue<number>;
}) => {
  const glideX = useSpring(x, GLIDE_SPRING);
  const glideY = useSpring(y, GLIDE_SPRING);
  const posX = reducedMotion ? x : glideX;
  const posY = reducedMotion ? y : glideY;
  const left = useTransform(posX, value => `${value * 100}%`);
  const top = useTransform(posY, value => `${value * 100}%`);
  const tilt = useSpring(
    useTransform(useVelocity(glideX), [-4, 4], [-16, 16]),
    PRESS_SPRING,
  );

  return (
    <m.span
      className={cn(
        "focus-visible:ring-ring/50 absolute z-10 size-4.5 -translate-x-1/2 -translate-y-1/2 rounded-full outline-none focus-visible:ring-3",
        className,
      )}
      style={{ left, top }}
      tabIndex={0}
      {...props}
    >
      <m.span
        animate={{ scale: dragging && !reducedMotion ? 0.78 : 1 }}
        className={cn(
          "block size-full rounded-full border-3 border-white",
          THUMB_SHADOW,
        )}
        initial={false}
        style={{ backgroundColor: color }}
        transition={PRESS}
      />

      <AnimatePresence>
        {dragging && !reducedMotion && (
          <m.span
            animate={{ opacity: 1, scale: 1, y: 0, transition: LOUPE_ENTER }}
            aria-hidden
            className="pointer-events-none absolute bottom-[calc(100%+12px)] left-1/2 size-10 origin-[50%_calc(100%+21px)] -translate-x-1/2"
            exit={{ opacity: 0, scale: 0.3, y: 16, transition: LOUPE_EXIT }}
            initial={{ opacity: 0, scale: 0.3, y: 16 }}
            style={{ rotate: tilt }}
          >
            <span
              className="block size-full -rotate-45 rounded-[50%_50%_50%_0] border-3 border-white shadow-lg"
              style={{ backgroundColor: loupeColor }}
            />
          </m.span>
        )}
      </AnimatePresence>
    </m.span>
  );
};

/** The arrow-key step: `small`, or ten times it with Shift. */
const arrowStep = (event: React.KeyboardEvent, small: number) =>
  event.shiftKey ? small * 10 : small;

const ColorArea = ({
  hsv,
  hex,
  onChange,
  reducedMotion,
}: {
  hex: string;
  hsv: Hsv;
  onChange: (hsv: Hsv) => void;
  reducedMotion: boolean;
}) => {
  const t = useTranslations("core.global.color_picker");
  const thumbRef = React.useRef<HTMLSpanElement>(null);
  const x = useMotionValue(hsv.s);
  const y = useMotionValue(1 - hsv.v);

  React.useEffect(() => {
    x.set(hsv.s);
    y.set(1 - hsv.v);
  }, [hsv.s, hsv.v, x, y]);

  const { dragging, handlers } = useTrackDrag({
    onStart: () => thumbRef.current?.focus({ preventScroll: true }),
    onMove: (s, top) => {
      onChange({ ...hsv, s, v: 1 - top });
    },
  });

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = arrowStep(event, 0.01);
    const moves: Record<string, Partial<Hsv>> = {
      ArrowLeft: { s: clamp(hsv.s - step) },
      ArrowRight: { s: clamp(hsv.s + step) },
      ArrowUp: { v: clamp(hsv.v + step) },
      ArrowDown: { v: clamp(hsv.v - step) },
    };
    const move = moves[event.key];
    if (!move) return;

    event.preventDefault();
    onChange({ ...hsv, ...move });
  };

  const saturation = Math.round(hsv.s * 100);
  const brightness = Math.round(hsv.v * 100);

  return (
    <div
      className="relative h-40 w-full cursor-crosshair touch-none rounded-xl after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-black/10 after:ring-inset"
      style={{
        backgroundImage: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))`,
      }}
      {...handlers}
    >
      <ColorThumb
        aria-label={t("area")}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={saturation}
        aria-valuetext={t("area_value", { saturation, brightness })}
        color={hex}
        dragging={dragging}
        loupeColor={hex}
        onKeyDown={onKeyDown}
        reducedMotion={reducedMotion}
        ref={thumbRef}
        role="slider"
        x={x}
        y={y}
      />
    </div>
  );
};

const HueSlider = ({
  hex,
  hue,
  onChange,
  reducedMotion,
}: {
  hex: string;
  hue: number;
  onChange: (hue: number) => void;
  reducedMotion: boolean;
}) => {
  const t = useTranslations("core.global.color_picker");
  const thumbRef = React.useRef<HTMLSpanElement>(null);
  const x = useMotionValue(hue / 360);
  const y = useMotionValue(0.5);

  React.useEffect(() => {
    x.set(hue / 360);
  }, [hue, x]);

  const { dragging, handlers } = useTrackDrag({
    inset: RAIL_INSET,
    onStart: () => thumbRef.current?.focus({ preventScroll: true }),
    onMove: left => {
      onChange(Math.round(left * 360));
    },
  });

  const onKeyDown = (event: React.KeyboardEvent) => {
    const keys: Record<string, number> = {
      ArrowLeft: hue - arrowStep(event, 1),
      ArrowDown: hue - arrowStep(event, 1),
      ArrowRight: hue + arrowStep(event, 1),
      ArrowUp: hue + arrowStep(event, 1),
      PageDown: hue - 10,
      PageUp: hue + 10,
      Home: 0,
      End: 360,
    };
    const next = keys[event.key];
    if (next === undefined) return;

    event.preventDefault();
    onChange(clamp(next, 0, 360));
  };

  return (
    <div
      className="relative h-3.5 w-full cursor-pointer touch-none rounded-full after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-black/10 after:ring-inset"
      style={{
        backgroundImage:
          "linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)",
      }}
      {...handlers}
    >
      <div className="absolute inset-y-0 right-2.25 left-2.25">
        <ColorThumb
          aria-label={t("hue")}
          aria-valuemax={360}
          aria-valuemin={0}
          aria-valuenow={hue}
          color={`hsl(${hue} 100% 50%)`}
          dragging={dragging}
          loupeColor={hex}
          onKeyDown={onKeyDown}
          reducedMotion={reducedMotion}
          ref={thumbRef}
          role="slider"
          x={x}
          y={y}
        />
      </div>
    </div>
  );
};

const EyeDropperButton = ({ onPick }: { onPick: (color: string) => void }) => {
  const t = useTranslations("core.global.color_picker");
  const EyeDropper = useEyeDropper();
  if (!EyeDropper) return null;

  return (
    <Button
      aria-label={t("eyedropper")}
      className="rounded-full"
      onClick={async () => {
        try {
          const { sRGBHex } = await new EyeDropper().open();
          onPick(sRGBHex);
        } catch (error) {
          // Escape closes the eyedropper by rejecting with an AbortError.
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }

          throw error;
        }
      }}
      size="icon"
      type="button"
      variant="outline"
    >
      <EyedropperIcon aria-hidden weight="duotone" />
    </Button>
  );
};

const FIELD_CLASS_NAME = "h-9 rounded-full tabular-nums";

// A whole color pasted into a field replaces the color (the panel handles the
// paste), so whatever was half typed there goes.
const dropDraftOnColorPaste =
  (setDraft: (draft: null) => void) =>
  (event: React.ClipboardEvent<HTMLInputElement>) => {
    if (parseColorInput(event.clipboardData.getData("text"))) setDraft(null);
  };

const HexField = ({
  hex,
  onCommit,
  reducedMotion,
}: {
  hex: string;
  onCommit: (hex: string) => void;
  reducedMotion: boolean;
}) => {
  const t = useTranslations("core.global.color_picker");
  // `null` while the field shows the picker's color, a string while typing.
  const [draft, setDraft] = React.useState<null | string>(null);
  const [scope, animate] = useAnimate<HTMLDivElement>();

  const commitDraft = () => {
    if (draft === null) return;
    setDraft(null);
    const next = normalizeHexDraft(draft);
    if (next) {
      if (next !== hex) onCommit(next);

      return;
    }
    if (!reducedMotion)
      animate(scope.current, SHAKE_KEYFRAMES, SHAKE_TRANSITION);
  };

  return (
    <div className="relative min-w-0 flex-1" ref={scope}>
      <span
        aria-hidden
        className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-mono text-sm"
      >
        #
      </span>
      <Input
        aria-label={t("hex")}
        autoComplete="off"
        className={cn(FIELD_CLASS_NAME, "ps-6 pe-3 font-mono uppercase")}
        maxLength={7}
        onBlur={commitDraft}
        onChange={event => {
          const next = event.target.value.replace(/[^\da-f]/gi, "").slice(0, 6);
          setDraft(next);
          // Six digits are a whole color, so the picker follows while typing.
          if (next.length === 6) onCommit(`#${next.toLowerCase()}`);
        }}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            commitDraft();
          }
        }}
        onPaste={dropDraftOnColorPaste(setDraft)}
        spellCheck={false}
        value={draft ?? hex.slice(1)}
      />
    </div>
  );
};

const ChannelField = ({
  label,
  max,
  name,
  onCommit,
  value,
}: {
  label: string;
  max: number;
  name: string;
  onCommit: (value: number) => void;
  value: number;
}) => {
  const [draft, setDraft] = React.useState<null | string>(null);

  const commitDraft = () => {
    if (draft === null) return;
    setDraft(null);
    if (draft !== "") onCommit(clamp(Number(draft), 0, max));
  };

  return (
    <div className="relative min-w-0 flex-1">
      <span
        aria-hidden
        className="text-muted-foreground pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-xs"
      >
        {label}
      </span>
      <Input
        aria-label={name}
        autoComplete="off"
        className={cn(FIELD_CLASS_NAME, "ps-4.5 pe-1 text-center")}
        inputMode="numeric"
        maxLength={3}
        onBlur={commitDraft}
        onChange={event => {
          setDraft(event.target.value.replace(/\D/g, ""));
        }}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            commitDraft();

            return;
          }
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

          event.preventDefault();
          const step = arrowStep(event, 1) * (event.key === "ArrowUp" ? 1 : -1);
          setDraft(null);
          onCommit(clamp(value + step, 0, max));
        }}
        onPaste={dropDraftOnColorPaste(setDraft)}
        value={draft ?? String(value)}
      />
    </div>
  );
};

/**
 * The inside of the `ColorPicker` popover. Keeps the color as HSV while it is
 * open, so the thumbs never drift through rounding, and calls `onChange` with
 * `#rrggbb`. Presets still write their own `hsl(...)` value. Copies the color
 * in the chosen format and takes a pasted color in any format.
 */
export const ColorPickerPanel = ({
  allowRemoveColor,
  onChange,
  value,
}: {
  allowRemoveColor?: boolean;
  onChange?: (value: string) => void;
  value: string;
}) => {
  const t = useTranslations("core.global");
  const reducedMotion = useReducedMotion() ?? false;
  const [hsv, setHsv] = React.useState(() => colorToHsv(value) ?? FALLBACK_HSV);
  const [format, setFormat] = React.useState<ColorFormat>("hex");
  // The value the panel last read, and the one it last wrote: an outside
  // change (a preset, a form reset) moves the thumbs, its own echo does not.
  const [seenValue, setSeenValue] = React.useState(value);
  const [emittedValue, setEmittedValue] = React.useState<string>();

  if (value !== seenValue) {
    setSeenValue(value);
    if (value !== emittedValue) {
      const next = colorToHsv(value, hsv);
      if (next) setHsv(next);
    }
  }

  const hex = hsvToHex(hsv);
  const rgb = hsvToRgb(hsv);
  const hsl = rgbToHsl(rgb);

  const commit = (next: Hsv) => {
    const nextHex = hsvToHex(next);
    setHsv(next);
    setEmittedValue(nextHex);
    onChange?.(nextHex);
  };

  const commitColor = (color: string, hue?: number) => {
    const next = colorToHsv(color, hsv);
    if (next) commit(hue === undefined ? next : { ...next, h: hue });
  };

  const channels =
    format === "rgb"
      ? [
          {
            key: "red",
            label: "R",
            name: t("color_picker.red"),
            max: 255,
            value: rgb[0],
          },
          {
            key: "green",
            label: "G",
            name: t("color_picker.green"),
            max: 255,
            value: rgb[1],
          },
          {
            key: "blue",
            label: "B",
            name: t("color_picker.blue"),
            max: 255,
            value: rgb[2],
          },
        ]
      : [
          {
            key: "hue",
            label: "H",
            name: t("color_picker.hue"),
            max: 360,
            value: hsl.h,
          },
          {
            key: "saturation",
            label: "S",
            name: t("color_picker.saturation"),
            max: 100,
            value: hsl.s,
          },
          {
            key: "lightness",
            label: "L",
            name: t("color_picker.lightness"),
            max: 100,
            value: hsl.l,
          },
        ];

  const commitChannel = (index: number, next: number) => {
    if (format === "rgb") {
      const nextRgb: Rgb = [...rgb];
      nextRgb[index] = next;
      commitColor(rgbToHex(nextRgb));

      return;
    }

    const nextHsl = [hsl.h, hsl.s, hsl.l];
    nextHsl[index] = next;
    const [h, s, l] = nextHsl;
    commitColor(rgbToHex(hslToRgb(h, s, l)), h);
  };

  const formatLabel = format.toUpperCase();

  // Any color pasted anywhere in the panel (a field, a thumb, a button)
  // becomes the color, and the fields switch to the format it came in.
  const onPaste = (event: React.ClipboardEvent) => {
    const pasted = parseColorInput(event.clipboardData.getData("text"));
    if (!pasted) return;

    event.preventDefault();
    commitColor(rgbToHex(pasted.rgb));
    if (pasted.format) setFormat(pasted.format);
  };

  const sections = [
    <ColorArea
      hex={hex}
      hsv={hsv}
      key="area"
      onChange={commit}
      reducedMotion={reducedMotion}
    />,
    <div className="flex items-center gap-3" key="hue">
      <EyeDropperButton onPick={color => commitColor(color)} />
      <HueSlider
        hex={hex}
        hue={Math.round(hsv.h)}
        onChange={h => {
          commit({ ...hsv, h });
        }}
        reducedMotion={reducedMotion}
      />
    </div>,
    <div className="flex items-center gap-1.5" key="fields">
      <Button
        aria-label={t("color_picker.format", { format: formatLabel })}
        className="text-muted-foreground w-12 shrink-0 rounded-full text-xs"
        onClick={() => {
          setFormat(FORMATS[(FORMATS.indexOf(format) + 1) % FORMATS.length]);
        }}
        type="button"
        variant="outline"
      >
        <ActionSwapText animation="roll" value={format}>
          {formatLabel}
        </ActionSwapText>
      </Button>

      {format === "hex" ? (
        <HexField
          hex={hex}
          onCommit={next => commitColor(next)}
          reducedMotion={reducedMotion}
        />
      ) : (
        <div className="flex min-w-0 flex-1 gap-1.5">
          {channels.map((channel, index) => (
            <ChannelField
              key={channel.key}
              label={channel.label}
              max={channel.max}
              name={channel.name}
              onCommit={next => {
                commitChannel(index, next);
              }}
              value={channel.value}
            />
          ))}
        </div>
      )}

      <CopyButton
        aria-label={t("color_picker.copy", { format: formatLabel })}
        className="rounded-full"
        content={formatColor(rgb, format)}
        size="icon"
      />
    </div>,
    <ColorPresetPicker
      className="w-full grid-cols-8 gap-2 px-0.5 pt-1 sm:w-full sm:gap-2"
      key="presets"
      onChange={onChange}
      value={value}
    />,
    allowRemoveColor && value ? (
      <Button
        className="w-full"
        key="remove"
        onClick={() => onChange?.("")}
        size="sm"
        type="button"
        variant="ghost"
      >
        <XIcon aria-hidden weight="duotone" />
        {t("remove")}
      </Button>
    ) : null,
  ].filter(section => section !== null);

  return (
    <MotionFeatures withLayoutAndDrag>
      {/* `contents` keeps the sections as the popover's own flex items. */}
      <div className="contents" onPaste={onPaste}>
        {sections.map((section, index) => (
          <m.div
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            initial={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: -6, filter: "blur(4px)" }
            }
            key={section.key}
            transition={
              reducedMotion
                ? { duration: 0.15 }
                : { ...SECTION_SPRING, delay: 0.04 + index * 0.035 }
            }
          >
            {section}
          </m.div>
        ))}
      </div>
    </MotionFeatures>
  );
};
