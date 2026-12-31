import { sql } from "drizzle-orm";

type Row = Record<string, unknown>;

export function identifier(name: string) {
  if (typeof name !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]{0,62}$/.test(name)) {
    throw new TypeError("Invalid relation identifier");
  }

  return sql.identifier(name);
}

export function rowsOf(result: unknown): Row[] {
  const rows =
    result && typeof result === "object" && "rows" in result
      ? result.rows
      : result;
  if (!Array.isArray(rows)) throw new TypeError("Expected PostgreSQL rows");

  return rows;
}
