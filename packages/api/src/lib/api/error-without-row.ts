import { describeError } from "@/lib/error-details";

import { pgConstraintName, pgErrorCode } from "./pg-error";

/**
 * The same failure without the row: Drizzle quotes every parameter in its
 * message, and Postgres the whole row in its details. The code and the
 * constraint stay, so `pgErrorCode` still tells a deadlock from a real problem.
 */
export const withoutRow = (error: unknown): Error =>
  Object.assign(new Error(describeError(error)), {
    code: pgErrorCode(error),
    constraint: pgConstraintName(error),
  });
