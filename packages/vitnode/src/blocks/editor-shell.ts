import type { CSSProperties } from "react";

export type ContentEditorShellMode = "editing" | "preview";

export const EDITOR_SHELL_STYLE = {
  "--editor-sheet-height": "min(24rem, 55dvh)",
  "--editor-sidebar-width": "clamp(20rem, 24vw, 22.5rem)",
} as CSSProperties;

export const EDITOR_SHELL_CLASS =
  "transition-[padding] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none";

export const EDITOR_SHELL_EDITING_CLASS =
  "pb-(--editor-sheet-height) md:pe-(--editor-sidebar-width) md:pb-0";

/**
 * How long the site takes to give the sidebar its room, and the sidebar to slide
 * into it. The editor stays mounted for this long after edit mode ends, so the
 * way out is animated too.
 */
export const EDITOR_SHELL_TRANSITION_MS = 200;
