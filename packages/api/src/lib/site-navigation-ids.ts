/**
 * The id rules of navigation rows and the plugin items they point at.
 * Browser-safe and dependency-free, so menus built in code can check ids
 * without loading the navigation schemas.
 */

/** A stable row or item id: letters, digits, `_` and `-`. */
export const SITE_NAVIGATION_ID_PATTERN = /^[\w-]{1,64}$/;

/**
 * A plugin id a row may point at: a package name such as `@vitnode/blog` or
 * `forum` (lowercase, at most one scope).
 */
export const SITE_NAVIGATION_PLUGIN_ID_PATTERN =
  /^(?:@[a-z\d][\w.-]{0,100}\/)?[a-z\d][\w.-]{0,100}$/;
