/**
 * The Phosphor weights an icon picked by name can use. `duotone` is the
 * default and is never written into a stored value.
 */
export const PHOSPHOR_ICON_WEIGHTS = ["duotone", "regular"] as const;

export type PhosphorIconWeight = (typeof PHOSPHOR_ICON_WEIGHTS)[number];

/**
 * A parsed emoji-or-icon value: one emoji, or a Phosphor icon name in kebab
 * case with its weight (`duotone` when `weight` is missing).
 */
export type EmojiIconValue =
  | { type: "emoji"; value: string }
  | {
      type: "icon";
      value: string;
      weight?: Exclude<PhosphorIconWeight, "duotone">;
    };

/** The longest stored value (`emoji:…` / `icon:…`) {@link parseEmojiIcon} accepts. */
export const EMOJI_ICON_MAX_LENGTH = 64;

const PHOSPHOR_ICON_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

let singleEmoji: RegExp | undefined;

export const isPhosphorIconName = (value: string): boolean =>
  PHOSPHOR_ICON_NAME.test(value);

export const isPhosphorIconWeight = (
  value: string,
): value is PhosphorIconWeight =>
  (PHOSPHOR_ICON_WEIGHTS as readonly string[]).includes(value);

/** An icon value with `weight` set only when it is not the default `duotone`. */
export const phosphorIconValue = (
  name: string,
  weight: PhosphorIconWeight = "duotone",
): Extract<EmojiIconValue, { type: "icon" }> =>
  weight === "duotone"
    ? { type: "icon", value: name }
    : { type: "icon", value: name, weight };

/** @deprecated Use isPhosphorIconName. Existing saved names use the same syntax. */
export const isLucideIconName = isPhosphorIconName;

export const isSingleEmoji = (value: string): boolean => {
  singleEmoji ??= /^\p{RGI_Emoji}$/v;

  return singleEmoji.test(value);
};

/**
 * Reads a stored `emoji:🚀`, `icon:newspaper` or `icon:newspaper:regular`
 * string (the optional last part is a {@link PhosphorIconWeight}). Returns
 * `undefined` for anything else: empty, longer than
 * {@link EMOJI_ICON_MAX_LENGTH}, an unknown scheme, more than one emoji, an
 * icon name that is not kebab case, or an unknown weight.
 */
export const parseEmojiIcon = (
  raw: null | string | undefined,
): EmojiIconValue | undefined => {
  const trimmed = raw?.trim();

  if (!trimmed || trimmed.length > EMOJI_ICON_MAX_LENGTH) return undefined;

  const separator = trimmed.indexOf(":");

  if (separator === -1) return undefined;

  const scheme = trimmed.slice(0, separator);
  const value = trimmed.slice(separator + 1);

  if (scheme === "icon") {
    const [name = "", weight = "duotone", ...rest] = value.split(":");

    return !rest.length &&
      isPhosphorIconName(name) &&
      isPhosphorIconWeight(weight)
      ? phosphorIconValue(name, weight)
      : undefined;
  }

  if (scheme === "emoji") {
    return isSingleEmoji(value) ? { type: "emoji", value } : undefined;
  }

  return undefined;
};

/**
 * The stored string for a value - `emoji:…`, `icon:…` or `icon:…:regular` -
 * or `""` for none.
 */
export const serializeEmojiIcon = (
  value: EmojiIconValue | null | undefined,
): string => {
  if (!value) return "";

  const weight =
    value.type === "icon" && value.weight ? `:${value.weight}` : "";

  return `${value.type}:${value.value}${weight}`;
};

export const iconNameToComponentName = (name: string): string =>
  name
    .split("-")
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");

export const componentNameToIconName = (name: string): string =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .replace(/([a-zA-Z])([0-9])/g, "$1-$2")
    .toLowerCase();

export const humanizeIconName = (name: string): string =>
  name
    .split("-")
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
