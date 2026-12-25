const DURATION_STEPS = [
  ["day", 86_400],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1],
] as const;

/**
 * Seconds as the two largest units worth reading: `[["hour", 3], ["minute", 12]]`.
 * Pure.
 */
export const durationParts = (
  seconds: number,
): [(typeof DURATION_STEPS)[number][0], number][] => {
  const exact = Math.round(Math.abs(seconds));
  // Seconds stop mattering after ten minutes.
  const total = exact < 600 ? exact : Math.round(exact / 60) * 60;
  const first = DURATION_STEPS.findIndex(([, size]) => total >= size);
  if (first === -1) return [["second", 0]];
  const [unit, size] = DURATION_STEPS[first] ?? ["second", 1];
  const next = DURATION_STEPS[first + 1];
  if (!next) return [[unit, total]];
  const [nextUnit, nextSize] = next;
  // Rounded to the smaller unit first, so 59 min 59 s reads as 1 hour.
  const rounded = Math.round(total / nextSize) * nextSize;
  if (first > 0 && rounded >= (DURATION_STEPS[first - 1]?.[1] ?? Infinity)) {
    return durationParts(rounded);
  }
  const rest = Math.round((rounded % size) / nextSize);

  return [
    [unit, Math.floor(rounded / size)],
    ...(rest > 0 ? [[nextUnit, rest] as [typeof nextUnit, number]] : []),
  ];
};

/** The seconds a reader sees: what `durationParts` says, without the rest it rounds off. */
export const shownSeconds = (seconds: number): number =>
  durationParts(seconds).reduce(
    (sum, [unit, value]) =>
      sum + value * (DURATION_STEPS.find(([step]) => step === unit)?.[1] ?? 1),
    0,
  );
