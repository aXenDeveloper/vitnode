/**
 * Keeps an avatar out of page transitions: the same member is on screen many
 * times, and only a page's own avatar takes part in them.
 */
export const NOT_SHARED = {
  "data-shared-item": undefined,
  "data-shared-part": undefined,
};
