import type { ModcpBoardReport, ModcpBoardStatus } from "../modcp-query";

export type BoardPerson = NonNullable<ModcpBoardReport["assignee"]>;

/** A spot on the board, named by the card next to it. */
export interface BoardPlace {
  anchorId: number;
  side: "above" | "below";
}

export interface BoardOverride {
  assignee: BoardPerson | null;
  /** Without one the card goes where its creation date puts it. */
  place: BoardPlace | null;
  status: ModcpBoardStatus;
}

export type BoardMove =
  | { kind: "claim" }
  | { kind: "reopen"; to: Exclude<ModcpBoardStatus, "done"> }
  | { kind: "resolve" }
  | { kind: "unassign" };

export const planBoardMove = (
  from: ModcpBoardStatus,
  to: ModcpBoardStatus,
): BoardMove | null => {
  if (from === to) return null;
  if (to === "done") return { kind: "resolve" };
  if (from === "done") return { kind: "reopen", to };

  return to === "in_progress" ? { kind: "claim" } : { kind: "unassign" };
};

export const optimisticOverride = ({
  me,
  place,
  row,
  to,
}: {
  me: BoardPerson;
  place: BoardPlace | null;
  row: ModcpBoardReport;
  to: ModcpBoardStatus;
}): BoardOverride => ({
  assignee:
    row.status === to
      ? row.assignee
      : to === "new"
        ? null
        : (row.assignee ?? me),
  place,
  status: to,
});

const timeOf = (value: Date | string): number => new Date(value).getTime();

const newestFirst = (
  left: Pick<ModcpBoardReport, "createdAt" | "id">,
  right: Pick<ModcpBoardReport, "createdAt" | "id">,
): number =>
  timeOf(right.createdAt) - timeOf(left.createdAt) || right.id - left.id;

/**
 * The spot at `index` in a column, counted without the moved card. `null` when
 * the column has no other card to stand next to.
 */
export const placeAt = (
  others: readonly Pick<ModcpBoardReport, "id">[],
  index: number,
): BoardPlace | null => {
  const above = others[index - 1];
  if (above) return { anchorId: above.id, side: "below" };
  const below = others[0];

  return below ? { anchorId: below.id, side: "above" } : null;
};

const indexOfPlace = (
  rows: readonly ModcpBoardReport[],
  row: ModcpBoardReport,
  place: BoardPlace | null,
): number => {
  if (place !== null) {
    const anchor = rows.findIndex(({ id }) => id === place.anchorId);
    if (anchor !== -1) return place.side === "above" ? anchor : anchor + 1;
  }
  const index = rows.findIndex(other => newestFirst(row, other) < 0);

  return index === -1 ? rows.length : index;
};

export type BoardColumns = Record<ModcpBoardStatus, ModcpBoardReport[]>;

/** The loaded columns in the server's order, with unsaved moves applied. */
export const boardColumns = ({
  loaded,
  overrides,
}: {
  loaded: BoardColumns;
  overrides: ReadonlyMap<number, BoardOverride>;
}): BoardColumns => {
  const rows = [...loaded.new, ...loaded.in_progress, ...loaded.done];
  const latest = new Map<number, ModcpBoardReport>();
  for (const row of rows) {
    const known = latest.get(row.id);
    if (!known || row.version > known.version) latest.set(row.id, row);
  }

  const columns: BoardColumns = { done: [], in_progress: [], new: [] };
  for (const row of rows) {
    if (latest.get(row.id) === row && !overrides.has(row.id)) {
      columns[row.status].push(row);
    }
  }
  for (const [id, { place, ...shown }] of overrides) {
    const row = latest.get(id);
    if (!row) continue;
    const column = columns[shown.status];
    const moved = { ...row, ...shown };
    column.splice(indexOfPlace(column, moved, place), 0, moved);
  }

  return columns;
};

export const columnCount = ({
  loaded,
  overrides,
  status,
  total,
}: {
  loaded: BoardColumns;
  overrides: ReadonlyMap<number, BoardOverride>;
  status: ModcpBoardStatus;
  total: number;
}): number => {
  let count = total;
  for (const row of [...loaded.new, ...loaded.in_progress, ...loaded.done]) {
    const override = overrides.get(row.id);
    if (!override || override.status === row.status) continue;
    if (override.status === status) count += 1;
    if (row.status === status) count -= 1;
  }

  return Math.max(0, count);
};
