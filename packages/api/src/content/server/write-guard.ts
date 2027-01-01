import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import type { ContentRecordContainer } from "../containers/server/policy";
import type { ContentDatabase } from "./service";

/** One write a {@link ContentWriteGuard} looks at, inside its transaction. */
export interface ContentGuardedWrite {
  /** Where the record will be filed once the write is done. */
  container: ContentRecordContainer | null;
  /** The locked row before the write; `null` when it is being created. */
  current: null | Record<string, unknown>;
  operation: "create" | "move" | "update";
  /** Only what the write changes, already parsed. */
  values: Record<string, unknown>;
}

/** What a guard adds to a write it let through. */
export interface ContentGuardResult {
  /**
   * Runs in the same transaction once the write is applied. Skipped for an
   * edit that waits for a moderator.
   */
  afterWrite?: () => Promise<void>;
  /** A move only: values to write along with it. */
  values?: Record<string, unknown>;
}

/**
 * A plugin's own rule for writes from the site and for moves, attached to a
 * model with `createContentModel(definition, { guardWrite })`. It runs in the
 * write's transaction, after access and before anything is saved.
 *
 * @throws {ContentPublicWriteInputError} to refuse the write with a `400`
 * naming the field.
 */
export type ContentWriteGuard = (
  c: Context,
  tx: ContentDatabase,
  write: ContentGuardedWrite,
) => Promise<ContentGuardResult | undefined>;

/** All records of one container on their way to another, as it is deleted. */
export interface ContentRefile {
  /** Column name -> Drizzle column of `table`. */
  columns: Record<string, PgColumn>;
  /** The container being deleted. */
  from: number;
  /** The content type's table. */
  table: PgTable;
  /** The container that takes them. */
  to: number;
}

/**
 * Adjusts a content type's records before a deleted container's are filed in
 * another one, attached with `createContentModel(definition, { beforeRefile })`.
 * They go in bulk, so {@link ContentWriteGuard} doesn't see them: clear here
 * what the new container doesn't allow. They are still filed in `from`. Runs in
 * the delete's transaction, so throwing keeps everything where it was.
 */
export type ContentRefileHook = (
  c: Context,
  tx: ContentDatabase,
  refile: ContentRefile,
) => Promise<void>;
