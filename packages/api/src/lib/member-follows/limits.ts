/** Members one member may follow under a new role. Browser-safe. */
export const ROLE_DEFAULT_MAX_FOLLOWING = 5000;

/** Highest follow cap a role can have; `null` is unlimited. Browser-safe. */
export const ROLE_MAX_FOLLOWING = 100_000;

/**
 * The reserved follow-context type of member follows: notification types and
 * follow lookups use it as the `contentTypeId` of a follow of a member, with
 * the member's id as `itemId`. Browser-safe.
 */
export const MEMBER_FOLLOW_CONTEXT_TYPE = "core.member";
