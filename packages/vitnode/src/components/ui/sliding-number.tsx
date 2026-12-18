import { cn } from "cn";
import React from "react";

import { useReducedMotion } from "@/hooks/use-reduced-motion";

import { formattedPlaces, numberPlaces } from "./sliding-number-utils";

const plainPlaces = (value: number) => {
  const plain = numberPlaces(value);
  return {
    fractionDigits: plain.fractionDigits,
    scaled: plain.scaled,
    segments: [
      ...(value < 0 && plain.scaled > 0
        ? [{ key: "minus", kind: "text" as const, text: "-" }]
        : []),
      ...plain.exponents.flatMap(exponent => [
        ...(exponent === -1
          ? [{ key: "decimal", kind: "text" as const, text: "." }]
          : []),
        { exponent, kind: "digit" as const },
      ]),
    ],
  };
};

// Reserve the roller's exact width during SSR, hydration and chunk loading.
const StaticDigits = ({
  fractionDigits,
  scaled,
  segments,
}: ReturnType<typeof formattedPlaces>) =>
  segments.map(segment => {
    if (segment.kind === "text") {
      return <span key={`text:${segment.key}`}>{segment.text}</span>;
    }

    return (
      <span
        className="inline-flex w-[1ch] justify-center"
        key={`digit:${segment.exponent}`}
      >
        {Math.floor(scaled / 10 ** (segment.exponent + fractionDigits)) % 10}
      </span>
    );
  });

// A missing animation chunk should still leave a readable, updating count.
const AnimatedDigits = React.lazy(async () => {
  const motion = await import("./sliding-number-motion").catch(() => null);
  return { default: motion?.AnimatedDigits ?? StaticDigits };
});

/**
 * A number whose digits roll to the new value when `value` changes. Pass an
 * `Intl.NumberFormat` as `formatter` for grouping, decimals or units. Jumps
 * without animation when the user prefers reduced motion.
 */
export const SlidingNumber = ({
  className,
  formatter,
  value,
  ...props
}: Omit<React.ComponentProps<"span">, "children"> & {
  formatter?: Intl.NumberFormat;
  value: number;
}) => {
  const shouldReduceMotion = useReducedMotion(true);
  const places = formatter
    ? formattedPlaces(formatter, value)
    : plainPlaces(value);
  const fallback = <StaticDigits {...places} />;

  return (
    <span
      className={cn("inline-flex items-center tabular-nums", className)}
      data-slot="sliding-number"
      {...props}
    >
      <span className="sr-only" data-slot="sliding-number-value">
        {formatter ? formatter.format(value) : value}
      </span>
      <span
        aria-hidden="true"
        className="inline-flex items-center leading-none"
      >
        {shouldReduceMotion ? (
          fallback
        ) : (
          <React.Suspense fallback={fallback}>
            <AnimatedDigits {...places} />
          </React.Suspense>
        )}
      </span>
    </span>
  );
};
