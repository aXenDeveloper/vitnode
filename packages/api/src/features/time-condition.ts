import type { SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

import { and, gte, lt } from "drizzle-orm";

import type { ColumnSpec } from "./columns";

import { addDays, todayIn } from "./schema";
import { momentAt } from "./times";

/** The rows of a date column that are past, upcoming, or on one day. */
export const timeCondition = (
  pg: PgColumn,
  { kind }: Pick<ColumnSpec, "kind">,
  value: string,
  timeZone: string,
): SQL | undefined => {
  if (value === "past" || value === "upcoming") {
    const now = kind === "date" ? todayIn(timeZone) : new Date();

    return value === "past" ? lt(pg, now) : gte(pg, now);
  }
  if (kind === "date") return and(gte(pg, value), lt(pg, addDays(value, 1)));

  return and(
    gte(pg, new Date(momentAt(value, "00:00", timeZone))),
    lt(pg, new Date(momentAt(addDays(value, 1), "00:00", timeZone))),
  );
};
