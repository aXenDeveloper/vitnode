import type {
  AnalyticsCohorts,
  AnalyticsValue,
} from "@vitnode/api/lib/analytics/contract";

import type { CohortLevel } from "./cohort-scale";

import { cohortLevel } from "./cohort-scale";

export interface CohortCell {
  /** `null` while the week isn't over or wasn't collected: never drawn as zero. */
  level: CohortLevel | null;
  value: AnalyticsValue;
  week: number;
}

/** A cohort's cells with the shade each is drawn in. */
export const cohortCells = (
  row: AnalyticsCohorts["rows"][number],
): CohortCell[] =>
  row.cells.map((value, week) => ({
    level: value.value === null ? null : cohortLevel(value.value),
    value,
    week,
  }));

const STEPS: Record<string, [number, number]> = {
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  ArrowUp: [-1, 0],
  End: [0, Infinity],
  Home: [0, -Infinity],
};

/** Where a key moves the focus in the grid, or `null` for any other key. */
export const moveInCohortGrid = (
  key: string,
  { column, row }: { column: number; row: number },
  { columns, rows }: { columns: number; rows: number },
): { column: number; row: number } | null => {
  const step = STEPS[key];
  if (!step) return null;
  const clamp = (value: number, size: number) =>
    Math.min(size - 1, Math.max(0, value));

  return {
    column: clamp(column + step[1], columns),
    row: clamp(row + step[0], rows),
  };
};
