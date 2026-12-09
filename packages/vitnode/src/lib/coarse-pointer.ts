/**
 * Whether the primary pointer is coarse (a finger). Use it to skip `autoFocus`
 * on a search field inside a picker: on a phone the keyboard would cover the
 * grid people opened the picker to tap. `false` during SSR.
 */
export const isCoarsePointer = (): boolean =>
  typeof window !== "undefined" &&
  window.matchMedia("(pointer: coarse)").matches;
