/**
 * Stretches a row's title link over the whole row (the row needs `relative`),
 * so a thumb can open it from anywhere on the row instead of hunting for one
 * line of text. Controls in the row sit above it with their own `relative`.
 */
export const STRETCHED_LINK =
  "after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring";
