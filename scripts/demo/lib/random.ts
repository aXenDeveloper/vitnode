/**
 * Numbers in [0, 1) that only depend on `seed`: the same text gives the same
 * sequence on every machine.
 */
export const seededRandom = (seed: string): (() => number) => {
  let state = [...seed].reduce(
    (hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0,
    2166136261,
  );

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Seeded draws for one part of the demo. */
export interface DemoStream {
  /** `true` with probability `p`. */
  chance: (p: number) => boolean;
  /** An independent stream, so drawing more in one part never moves another. */
  fork: (label: string) => DemoStream;
  /** Evenly between `min` and `max`. */
  between: (min: number, max: number) => number;
  /** Log-normal around `median`; `spread` 0.5 is tame, 1.5 has a long tail. */
  around: (median: number, spread: number) => number;
  next: () => number;
  pick: <T>(list: readonly T[]) => T;
  /** One of `list`, as often as its weight says; `undefined` when none may be picked. */
  pickWeighted: <T>(
    list: readonly T[],
    weight: (item: T) => number,
  ) => T | undefined;
  shuffle: <T>(list: readonly T[]) => T[];
}

/**
 * A stream named by the run's `--seed` and `label`. The modules' own
 * `context.random` is a different sequence, so what is drawn here never
 * changes who reacts to what in the hand-written conversations.
 */
export const demoStream = (seed: string, label: string): DemoStream => {
  const next = seededRandom(`${seed}\u0000${label}`);

  return {
    around: (median, spread) => {
      // Box-Muller; `1 -` keeps the logarithm away from zero.
      const normal =
        Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());

      return median * Math.exp(normal * spread);
    },
    between: (min, max) => min + next() * (max - min),
    chance: p => next() < p,
    fork: child => demoStream(seed, `${label}/${child}`),
    next,
    pick: list => {
      const item = list[Math.floor(next() * list.length)];
      if (item === undefined) throw new Error("Nothing to pick from.");

      return item;
    },
    pickWeighted: (list, weight) => {
      const weights = list.map(item => Math.max(0, weight(item)));
      const total = weights.reduce((sum, value) => sum + value, 0);
      // Drawn even with nothing to pick, so the sequence stays in step.
      let left = next() * total;
      if (total <= 0) return undefined;
      for (const [index, value] of weights.entries()) {
        left -= value;
        if (left < 0 && value > 0) return list[index];
      }

      return list[weights.findLastIndex(value => value > 0)];
    },
    shuffle: list => {
      const result = [...list];
      for (let index = result.length - 1; index > 0; index--) {
        const other = Math.floor(next() * (index + 1));
        [result[index], result[other]] = [
          result[other] as (typeof result)[number],
          result[index] as (typeof result)[number],
        ];
      }

      return result;
    },
  };
};
