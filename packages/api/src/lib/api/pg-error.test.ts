import { describe, expect, it } from "vitest";

import { isForeignKeyViolation, isUniqueViolation } from "../db-errors";
import {
  BUN_SQL_SERVER_ERROR_CODE,
  isPgReferenceViolation,
  pgConstraintName,
  pgErrorCode,
} from "./pg-error";

// The fields each driver sets on a unique violation, as they throw it.
const postgresJsError = {
  name: "PostgresError",
  code: "23505",
  constraint_name: "core_users_email_unique",
};
const bunSqlError = {
  name: "PostgresError",
  code: BUN_SQL_SERVER_ERROR_CODE,
  errno: "23505",
  constraint: "core_users_email_unique",
};
// Drizzle wraps the driver's error.
const wrapped = (cause: object) => ({ name: "DrizzleQueryError", cause });

describe.each([
  ["postgres.js", postgresJsError],
  ["Bun.SQL", bunSqlError],
])("a %s error", (_driver, error) => {
  it("gives its SQLSTATE, also through Drizzle's wrapper", () => {
    expect(pgErrorCode(error)).toBe("23505");
    expect(pgErrorCode(wrapped(error))).toBe("23505");
  });

  it("gives its constraint, also through Drizzle's wrapper", () => {
    expect(pgConstraintName(wrapped(error))).toBe("core_users_email_unique");
  });

  it("is a unique violation and nothing else", () => {
    expect(isUniqueViolation(wrapped(error))).toBe(true);
    expect(isForeignKeyViolation(wrapped(error))).toBe(false);
    expect(isPgReferenceViolation(wrapped(error))).toBe(false);
  });
});

describe("pgErrorCode", () => {
  it("keeps Bun's own code when the server sent no SQLSTATE", () => {
    expect(pgErrorCode({ code: "ERR_POSTGRES_CONNECTION_CLOSED" })).toBe(
      "ERR_POSTGRES_CONNECTION_CLOSED",
    );
  });

  it("finds nothing on a value that is not an error object", () => {
    expect(pgErrorCode("23505")).toBeUndefined();
    expect(pgErrorCode(null)).toBeUndefined();
  });
});
