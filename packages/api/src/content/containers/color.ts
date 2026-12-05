import type {
  AnyContentContainerDefinition,
  ContentContainerColorField,
} from "./types";

import { colorToHex, hexRegex, normalizeColorString } from "../../lib/colors";

export const CONTENT_CONTAINER_COLOR_MAX_LENGTH = 64;

export const contentContainerColorFields = (
  definition: AnyContentContainerDefinition,
): [string, ContentContainerColorField][] =>
  Object.entries(definition.fields).flatMap(([name, fieldValue]) =>
    fieldValue.kind === "color" ? [[name, fieldValue]] : [],
  );

/**
 * Reads a container color: a hex, `rgb()`, `hsl()` or `oklch()` string, as the
 * AdminCP color picker writes it. Returns the normalized value (lowercase, one
 * space between tokens, `#` before a hex), or `undefined` for anything else -
 * named colors and arbitrary CSS included, so a stored value is always safe to
 * drop into a `style` attribute. Browser-safe.
 *
 * @example
 * ```tsx
 * const color = parseContentContainerColor(forum.metadata.color);
 * <span style={color ? { backgroundColor: color } : undefined} />
 * ```
 */
export const parseContentContainerColor = (
  raw: null | string | undefined,
): string | undefined => {
  const value = normalizeColorString(raw ?? "");
  if (value === "" || value.length > CONTENT_CONTAINER_COLOR_MAX_LENGTH) {
    return undefined;
  }
  if (colorToHex(value) === undefined) return undefined;

  return hexRegex.test(value) && !value.startsWith("#") ? `#${value}` : value;
};

/**
 * Validates and normalizes every color field present in `metadata`: `""`
 * becomes `null`, a valid color its normalized form, anything else `refuse`s.
 */
export const normalizeContentContainerColors = (
  definition: AnyContentContainerDefinition,
  metadata: Record<string, unknown>,
  refuse: (message: string) => never,
): Record<string, unknown> => {
  const fields = contentContainerColorFields(definition);
  if (fields.length === 0) return metadata;

  const normalized = { ...metadata };
  for (const [name] of fields) {
    const raw = metadata[name];
    if (raw === undefined) continue;
    if (raw === null || (typeof raw === "string" && raw.trim() === "")) {
      normalized[name] = null;
      continue;
    }

    const color =
      typeof raw === "string" ? parseContentContainerColor(raw) : undefined;
    if (color === undefined) {
      return refuse(
        `"${name}" is not a color. Use a hex, rgb(), hsl() or oklch() value.`,
      );
    }
    normalized[name] = color;
  }

  return normalized;
};
