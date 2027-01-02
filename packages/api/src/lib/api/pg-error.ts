/** Postgres error codes VitNode tells apart. */
export const PG_ERROR_CODES = {
  deadlock: "40P01",
  foreignKeyViolation: "23503",
  notNullViolation: "23502",

  restrictViolation: "23001",
  undefinedColumn: "42703",
  undefinedTable: "42P01",
  uniqueViolation: "23505",
} as const;

/**
 * The code `Bun.SQL` gives every error the server sent. The SQLSTATE itself
 * (`23505`...) is in `errno`, and the constraint in `constraint`, where
 * `postgres.js` uses `code` and `constraint_name`.
 */
export const BUN_SQL_SERVER_ERROR_CODE = "ERR_POSTGRES_SERVER_ERROR";

/**
 * The SQLSTATE of one error object (not its causes), whichever driver - or
 * any other library - threw it. Pure.
 */
export const ownPgErrorCode = (error: object): string | undefined => {
  const { code, errno } = error as { code?: unknown; errno?: unknown };
  if (
    code === BUN_SQL_SERVER_ERROR_CODE &&
    typeof errno === "string" &&
    errno !== ""
  ) {
    return errno;
  }

  return typeof code === "string" && code !== "" ? code : undefined;
};

export const pgErrorCode = (error: unknown, depth = 0): string | undefined => {
  if (typeof error !== "object" || error === null || depth > 3) {
    return undefined;
  }

  const code = ownPgErrorCode(error);
  if (code) return code;

  return pgErrorCode((error as { cause?: unknown }).cause, depth + 1);
};

export const pgConstraintName = (
  error: unknown,
  depth = 0,
): string | undefined => {
  if (typeof error !== "object" || error === null || depth > 3) {
    return undefined;
  }

  const {
    cause,
    constraint,
    constraint_name: name,
  } = error as {
    cause?: unknown;
    constraint?: unknown;
    constraint_name?: unknown;
  };
  // `constraint_name` from postgres.js, `constraint` from Bun.SQL.
  if (typeof name === "string" && name !== "") return name;
  if (typeof constraint === "string" && constraint !== "") return constraint;

  return pgConstraintName(cause, depth + 1);
};

/** The table or column isn't there: a migration hasn't been applied. */
export const isPgSchemaMissing = (error: unknown): boolean => {
  const code = pgErrorCode(error);

  return (
    code === PG_ERROR_CODES.undefinedColumn ||
    code === PG_ERROR_CODES.undefinedTable
  );
};

export const isPgReferenceViolation = (error: unknown): boolean => {
  const code = pgErrorCode(error);

  return (
    code === PG_ERROR_CODES.foreignKeyViolation ||
    code === PG_ERROR_CODES.restrictViolation
  );
};
