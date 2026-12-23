import { pageViewTransitionTypes } from "./active-runtime";

/**
 * The `view-transition-name` of the site logo, so it morphs between pages.
 * Give your own logo element this name (once per page) to keep the effect.
 */
export const LOGO_VIEW_TRANSITION_NAME = "vitnode-logo";

export const HEADER_VIEW_TRANSITION_NAMES = {
  actions: "vitnode-header-actions",
  bar: "vitnode-header",
  navigation: "vitnode-header-navigation",
} as const;

export { pageViewTransitionTypes };
export { PageRegion, usePageRegion } from "./region";
export { PAGE_VIEW_TRANSITION_TYPE } from "./runtime";
export { sharedItemPart, sharedPagePart, type SharedPart } from "./shared";

/**
 * The router's `defaultViewTransition`. A page that is ready within 100 ms
 * slides in, Back slides the other way, and tabs move by their order; a slower
 * page fades in. Search and hash changes don't animate. With reduced motion
 * every page fades. Pass `false` to swap pages instantly, e.g. from
 * `vitNodeConfig.viewTransitions`.
 */
export const navigationViewTransition = (enabled = true) =>
  enabled ? { types: pageViewTransitionTypes } : false;
