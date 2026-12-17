/**
 * Covers what the on-screen keyboard leaves visible (`useVisualViewportBox`
 * on an ancestor), or the whole screen without a keyboard.
 */
export const visibleViewportClassName =
  "inset-x-0 top-[var(--visual-viewport-top,0px)] bottom-auto h-[var(--visual-viewport-height,100%)]";

const modalScrimSurfaceClassName =
  "fixed inset-0 isolate z-50 bg-black/30 supports-backdrop-filter:backdrop-blur-xs reduced-transparency:backdrop-blur-none dark:bg-black/60";

export const modalScrimClassName = `${modalScrimSurfaceClassName} transition-opacity ease-fluid data-ending-style:opacity-0 data-starting-style:opacity-0 starting:opacity-0 motion-reduce:transition-none`;

// Transitions rather than keyframes, so closing mid-open reverses from where
// it is instead of jumping to the end state.
export const dialogScrimClassName = `${modalScrimSurfaceClassName} transition-opacity ease-fluid duration-200 data-ending-style:duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0`;

export const dialogPopupMotionClassName =
  "transition-[opacity,translate,scale,top] ease-fluid duration-200 data-ending-style:duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-opacity motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:scale-100";

export const dialogFrameClassName =
  "bg-popover text-popover-foreground inset-ring-border ring-border ring-offset-muted rounded-md shadow-xl outline-none inset-ring ring-1 ring-offset-8";

/** A Frame supplies the panel, gutter and footer inside this popup. */
export const framedPopupClassName =
  "bg-background text-foreground w-[calc(100%-2rem)] max-h-[calc(var(--visual-viewport-height,100dvh)-2rem)] overflow-y-auto overscroll-contain rounded-xl p-0 shadow-xl outline-none sm:max-w-md";

export const dialogFooterFrameClassName =
  "bg-muted before:bg-popover relative -mx-6 -mb-6 px-0 pt-6 pb-1 before:absolute before:inset-x-0 before:top-0 before:h-3 before:rounded-b-md before:border-x before:border-b before:border-border";

// The nested dialog's own scrim covers this one; it only shrinks and moves.
export const dialogStackClassName =
  "transition-[translate,scale] motion-reduce:transition-none data-nested-dialog-open:translate-y-[calc(-50%+var(--dialog-stack-offset,0px))] data-nested-dialog-open:scale-(--dialog-stack-scale,1)";
