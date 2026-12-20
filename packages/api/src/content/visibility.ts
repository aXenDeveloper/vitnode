import type { CONTENT_VISIBILITY_ACTIONS } from "./const";
import type { ContentVisibilityFilter } from "./types";

export type ContentVisibilityAction =
  (typeof CONTENT_VISIBILITY_ACTIONS)[number];

/** Whether a moderator has hidden the record (`hiddenAt` is set). */
export const isContentHidden = (row: { hiddenAt?: unknown }): boolean =>
  row.hiddenAt !== null && row.hiddenAt !== undefined && row.hiddenAt !== "";

/**
 * Whether the record is in the Recycle Bin (`trashedAt` is set). Browser-safe.
 * A trashed record is never public, whatever its status or visibility says.
 */
export const isContentTrashed = (row: object): boolean => {
  const { trashedAt } = row as { trashedAt?: unknown };

  return trashedAt !== null && trashedAt !== undefined && trashedAt !== "";
};

export interface ContentVisibilityTransition {
  action: ContentVisibilityAction;
  destructive: boolean;
  to: ContentVisibilityFilter;
}

const HIDE: ContentVisibilityTransition = {
  action: "hide",
  destructive: true,
  to: "hidden",
};

const UNHIDE: ContentVisibilityTransition = {
  action: "unhide",
  destructive: false,
  to: "visible",
};

/** The hide/unhide transition a moderator toggle offers for this row. */
export const contentVisibilityTransition = (row: {
  hiddenAt?: unknown;
}): ContentVisibilityTransition => (isContentHidden(row) ? UNHIDE : HIDE);
