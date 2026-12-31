import { PG_ERROR_CODES, pgErrorCode } from "./api/pg-error";

export const isUniqueViolation = (error: unknown): boolean =>
  pgErrorCode(error) === PG_ERROR_CODES.uniqueViolation;

export const isForeignKeyViolation = (error: unknown): boolean =>
  pgErrorCode(error) === PG_ERROR_CODES.foreignKeyViolation;
