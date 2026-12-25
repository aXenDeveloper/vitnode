/**
 * What an access policy decides, in prerequisite order: `read` needs `view`,
 * and `create`, `comment` and `downloadAttachments` each need `read` but not
 * one another. `create` is starting a new top-level record in the scope, such
 * as a forum topic; `comment` is replying to one.
 */
export const CONTENT_ACCESS_ACTIONS = [
  "view",
  "read",
  "create",
  "comment",
  "downloadAttachments",
] as const;

export const CONTENT_ACCESS_MODES = ["everyone", "members", "roles"] as const;

/** The action each action needs first, or `null` for `view`. */
export const CONTENT_ACCESS_PREREQUISITES = {
  view: null,
  read: "view",
  create: "read",
  comment: "read",
  downloadAttachments: "read",
} as const;

/**
 * The actions an administrator may close to everybody with an empty role list:
 * all of them. Kept for code written when only some could be; read
 * {@link CONTENT_ACCESS_ACTIONS} instead.
 */
export const CONTENT_ACCESS_NOBODY_ACTIONS: readonly (typeof CONTENT_ACCESS_ACTIONS)[number][] =
  CONTENT_ACCESS_ACTIONS;

/** The most roles one audience may list. */
export const CONTENT_ACCESS_MAX_ROLES = 100;

/** The most scopes one effective-access check takes. */
export const CONTENT_ACCESS_MAX_EFFECTIVE_SCOPES = 50;

/** Why access rules were refused, by the AdminCP routes and server calls. */
export const CONTENT_ACCESS_ERROR_CODES = [
  "invalidAccess",
  "notFound",
  "unknownRole",
  "unsupportedStorage",
] as const;

export type ContentAccessErrorCode =
  (typeof CONTENT_ACCESS_ERROR_CODES)[number];

/**
 * The `code` of the 403 body a public detail route answers when a record
 * exists in a scope the viewer may see but not read. The body is the limited
 * `{ accessRequired, code }` shape, never the record.
 */
export const CONTENT_ACCESS_REQUIRED_CODE = "CONTENT_ACCESS_REQUIRED";
