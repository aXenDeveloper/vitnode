import { colorToHex, convertColor } from "@vitnode/api/lib/colors";

/** Hue in degrees (0-360), saturation and value as fractions (0-1). */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

export type Rgb = [red: number, green: number, blue: number];

/** Where the picker starts when the field is empty or holds no parsable color. */
export const FALLBACK_HSV: Hsv = { h: 215, s: 0.85, v: 0.91 };

export const clamp = (value: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, value));

export const hsvToRgb = ({ h, s, v }: Hsv): Rgb => {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;

    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
  };

  return [channel(5), channel(3), channel(1)];
};

export const rgbToHsv = ([red, green, blue]: Rgb): Hsv => {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  let h = 0;

  if (delta !== 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
  }

  return {
    h: (h * 60 + 360) % 360,
    s: max === 0 ? 0 : delta / max,
    v: max,
  };
};

export const rgbToHex = (rgb: Rgb) =>
  `#${rgb.map(channel => channel.toString(16).padStart(2, "0")).join("")}`;

export const hexToRgb = (hex: string): Rgb =>
  [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16)) as Rgb;

export const hsvToHex = (hsv: Hsv) => rgbToHex(hsvToRgb(hsv));

/** Rounded `{ h, s, l }` (degrees and percents) for the HSL channel inputs. */
export const rgbToHsl = ([red, green, blue]: Rgb) => {
  const { h, l, s } = convertColor.RGBToHSL(red, green, blue);

  return { h: Math.round(h), s: Math.round(s), l: Math.round(l) };
};

export const hslToRgb = (h: number, s: number, l: number): Rgb =>
  hexToRgb(`#${convertColor.hslToHex({ h, s, l })}`);

/**
 * Reads any color string the picker understands (hex, `rgb()`, `hsl()`,
 * `oklch()`) into HSV. A gray or black has no hue of its own, so it keeps
 * `previous`'s hue (and saturation, for black) and the thumbs stay put.
 */
export const colorToHsv = (value: string, previous?: Hsv): Hsv | undefined => {
  const hex = colorToHex(value);
  if (!hex) return undefined;

  const next = rgbToHsv(hexToRgb(hex));
  if (!previous) return next;
  if (next.v === 0) return { ...previous, v: 0 };
  if (next.s === 0) return { ...next, h: previous.h };

  return next;
};

/** Expands `#abc` to `#aabbcc`; returns `undefined` for anything but 3 or 6 hex digits. */
export const normalizeHexDraft = (draft: string): string | undefined => {
  const digits = draft.replace(/^#/, "").toLowerCase();
  if (!/^(?:[\da-f]{3}|[\da-f]{6})$/.test(digits)) return undefined;

  return `#${
    digits.length === 3
      ? digits
          .split("")
          .map(digit => digit + digit)
          .join("")
      : digits
  }`;
};

export type ColorFormat = "hex" | "hsl" | "rgb";

const BARE_HEX = /^#?(?:[\da-f]{6})$/i;
const SHORT_HEX = /^#(?:[\da-f]{3})$/i;
const COLOR_FUNCTION = /^(rgb|hsl)a?\((.*)\)$/i;

const parseNumber = (part: string) => Number.parseFloat(part);

/**
 * Reads a pasted color: `#rgb`, `#rrggbb` (the `#` may be left out for six
 * digits), `rgb()`/`rgba()` and `hsl()`/`hsla()` with commas or spaces, or
 * anything `colorToHex` understands, like `oklch()`. Alpha is dropped. Returns
 * the color and, for hex/rgb/hsl, the format it was written in.
 */
export const parseColorInput = (
  text: string,
): undefined | { format?: ColorFormat; rgb: Rgb } => {
  const input = text.trim().replace(/;$/, "");

  if (BARE_HEX.test(input) || SHORT_HEX.test(input)) {
    const hex = normalizeHexDraft(input);

    return hex ? { format: "hex", rgb: hexToRgb(hex) } : undefined;
  }

  const fn = COLOR_FUNCTION.exec(input);
  if (fn) {
    const [first, second, third] = fn[2]
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(part => part.trim().toLowerCase());
    if (third === undefined) return undefined;

    if (fn[1].toLowerCase() === "rgb") {
      const rgb = [first, second, third].map(part =>
        Math.round(
          clamp(
            part.endsWith("%") ? parseNumber(part) * 2.55 : parseNumber(part),
            0,
            255,
          ),
        ),
      ) as Rgb;

      return rgb.some(Number.isNaN) ? undefined : { format: "rgb", rgb };
    }

    const h = ((parseNumber(first.replace("deg", "")) % 360) + 360) % 360;
    const s = clamp(parseNumber(second), 0, 100);
    const l = clamp(parseNumber(third), 0, 100);
    if ([h, s, l].some(Number.isNaN)) return undefined;

    return { format: "hsl", rgb: hslToRgb(h, s, l) };
  }

  const hex = colorToHex(input);

  return hex ? { rgb: hexToRgb(hex) } : undefined;
};

/** The color written the way the format's fields show it, for copying. */
export const formatColor = (rgb: Rgb, format: ColorFormat): string => {
  if (format === "rgb") return `rgb(${rgb.join(", ")})`;
  if (format === "hsl") {
    const { h, l, s } = rgbToHsl(rgb);

    return `hsl(${h}, ${s}%, ${l}%)`;
  }

  return rgbToHex(rgb);
};
