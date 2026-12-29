// Share the two default count formats across lists, keeping only the last
// locale. Custom formats are never cached.
let counts:
  | undefined
  | { compact?: Intl.NumberFormat; full?: Intl.NumberFormat; locale: string };

const compactCount = (locale: string, options?: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
    ...options,
    compactDisplay: "short",
    notation: "compact",
  });

export const countFormatter = (
  locale: string,
  compact: boolean,
  options?: Intl.NumberFormatOptions,
) => {
  if (options !== undefined)
    return compact
      ? compactCount(locale, options)
      : new Intl.NumberFormat(locale, options);

  if (counts?.locale !== locale) counts = { locale };
  return compact
    ? (counts.compact ??= compactCount(locale))
    : (counts.full ??= new Intl.NumberFormat(locale));
};

let plainNumber: Intl.NumberFormat | undefined;

export const digitFaceOffset = (face: number, rolled: number) => {
  const current = ((rolled % 10) + 10) % 10;
  const offset = (10 + face - current) % 10;

  return offset > 5 ? offset - 10 : offset;
};

const splitPlaces = (scaled: number, digits: number, fractionDigits = 0) => ({
  exponents: Array.from(
    { length: digits + fractionDigits },
    (_, index) => digits - index - 1,
  ),
  fractionDigits,
  scaled,
});

export const numberPlaces = (value: number) => {
  const absolute = Math.abs(value);
  if (Number.isSafeInteger(absolute))
    return splitPlaces(absolute, String(absolute).length);

  plainNumber ??= new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 6,
    useGrouping: false,
  });
  const [integer = "0", fraction = ""] = plainNumber
    .format(absolute)
    .split(".");

  return splitPlaces(
    Number(integer + fraction),
    integer.length,
    fraction.length,
  );
};

export type NumberSegment =
  | { exponent: number; kind: "digit" }
  | { key: string; kind: "text"; text: string };

const ASCII_DIGITS = /^\d*$/;

export const formattedPlaces = (
  formatter: Intl.NumberFormat,
  value: number,
): {
  fractionDigits: number;
  scaled: number;
  segments: NumberSegment[];
} => {
  const parts = formatter.formatToParts(value);
  let integer = "";
  let fraction = "";
  for (const part of parts) {
    if (part.type === "minusSign" && part.value === "-") part.value = "−";
    if (part.type === "integer") integer += part.value;
    if (part.type === "fraction") fraction += part.value;
  }

  if (!ASCII_DIGITS.test(integer + fraction)) {
    return {
      fractionDigits: 0,
      scaled: 0,
      segments: [
        { key: "value", kind: "text", text: parts.map(p => p.value).join("") },
      ],
    };
  }

  let exponent = integer.length - 1;
  const seen = new Map<string, number>();
  const keyOf = (type: string) => {
    const count = seen.get(type) ?? 0;
    seen.set(type, count + 1);

    return `${type}-${count}`;
  };

  return {
    fractionDigits: fraction.length,
    scaled: Number(integer + fraction),
    segments: parts.flatMap((part): NumberSegment[] =>
      part.type === "integer" || part.type === "fraction"
        ? [...part.value].map(() => ({ exponent: exponent--, kind: "digit" }))
        : [{ key: keyOf(part.type), kind: "text", text: part.value }],
    ),
  };
};
