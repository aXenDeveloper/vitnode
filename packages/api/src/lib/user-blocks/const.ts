/**
 * How far a member shuts another out. `ignore` collapses their content and
 * drops the notifications they cause; `block` also stops them from mentioning
 * the member. Browser-safe.
 */
export const USER_BLOCK_LEVELS = ["ignore", "block"] as const;

export type UserBlockLevel = (typeof USER_BLOCK_LEVELS)[number];

/** Most members one member can ignore or block. Browser-safe. */
export const USER_BLOCKS_MAX = 1000;

/** The `error` of a refused `PUT /users/blocks/{userId}`. Browser-safe. */
export const USER_BLOCK_ERROR_CODES = [
  "cannot_block_self",
  "cannot_block_staff",
  "limit_reached",
  "not_found",
] as const;

export type UserBlockErrorCode = (typeof USER_BLOCK_ERROR_CODES)[number];
