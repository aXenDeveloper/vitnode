/** Lower bounds of the six shades. Zero has none: it is an empty cell. */
export const COHORT_LEVEL_BOUNDS = [0, 0.1, 0.2, 0.35, 0.5, 0.75] as const;

export type CohortLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** The shade of a return rate: 0 for nobody, then 1 to 6. Pure. */
export const cohortLevel = (value: number): CohortLevel =>
  value <= 0
    ? 0
    : (COHORT_LEVEL_BOUNDS.filter(bound => value >= bound)
        .length as CohortLevel);

/**
 * The shades as CSS variables, `--cohort-0` to `--cohort-6`, on whatever holds
 * the cells. One hue away from the surface, past `chart-1` for the last: darker
 * on a light card, lighter on a dark one. `--cohort-on-*` is the text on the
 * two strongest; both pairs pass 4.5:1.
 */
export const COHORT_SCALE_CLASS =
  "[--cohort-0:transparent] [--cohort-1:color-mix(in_oklab,var(--chart-1)_12%,var(--card))] [--cohort-2:color-mix(in_oklab,var(--chart-1)_26%,var(--card))] [--cohort-3:color-mix(in_oklab,var(--chart-1)_42%,var(--card))] [--cohort-4:color-mix(in_oklab,var(--chart-1)_60%,var(--card))] [--cohort-5:var(--chart-1)] [--cohort-6:color-mix(in_oklab,var(--chart-1)_60%,var(--foreground))] [--cohort-on-5:white] [--cohort-on-6:white] dark:[--cohort-5:color-mix(in_oklab,var(--chart-1)_84%,var(--card))] dark:[--cohort-on-6:var(--card)]";

export const cohortColor = (level: CohortLevel) => `var(--cohort-${level})`;

export const cohortTextColor = (level: CohortLevel) =>
  level >= 5 ? `var(--cohort-on-${level})` : "var(--foreground)";
