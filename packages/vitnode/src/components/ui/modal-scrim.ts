const modalScrimSurfaceClassName =
  "fixed inset-0 isolate z-50 bg-black/20 dark:bg-black/60";

export const modalScrimClassName = `${modalScrimSurfaceClassName} transition-opacity ease-fluid data-ending-style:opacity-0 data-starting-style:opacity-0 starting:opacity-0 motion-reduce:transition-none`;

// Keep the panel and backdrop in sync. The gentler exit curve keeps the fade
// visible through the short close, even when the opening is interrupted.
// `starting:` covers a dialog whose code arrives after the click: it mounts
// already open, and Base UI then sets no `data-starting-style`.
const dialogFadeClassName =
  "ease-fluid duration-(--motion-dialog-enter) data-starting-style:opacity-0 starting:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-(--motion-dialog-exit) data-ending-style:ease-(--motion-ease-exit)";

export const dialogScrimClassName = `${modalScrimSurfaceClassName} transition-opacity ${dialogFadeClassName}`;

// Matching endpoints let the browser reverse scale and opacity together.
export const dialogPopupMotionClassName = `${dialogFadeClassName} transition-[opacity,translate,scale] data-starting-style:scale-96 starting:scale-96 data-ending-style:scale-96 motion-reduce:transition-opacity motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:scale-100 motion-reduce:starting:scale-100`;

export const dialogFrameClassName =
  "bg-popover text-popover-foreground ring-muted inset-ring-border rounded-md shadow-xl ring-4 outline-none inset-ring";

/** A Card supplies the panel, gutter and footer inside this popup. */
export const framedPopupClassName =
  "bg-background text-foreground w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain ring-border rounded-xl p-0 shadow-xl ring-1 outline-none sm:max-w-md";

export const dialogFooterFrameClassName =
  "bg-muted text-foreground before:bg-popover before:border-border relative -mx-5 -mb-5 px-1 pt-5 pb-1 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-3 before:rounded-b-md before:border-x before:border-b";

/**
 * Footer actions share one line when they fit. On phones they fill it, and
 * wrap with the last (main) action on top when they do not fit.
 */
export const modalActionsClassName =
  "flex flex-wrap-reverse gap-2 max-sm:*:grow sm:justify-end";

// The nested dialog's own scrim covers this one; it only shrinks and moves.
export const dialogStackClassName =
  "transition-[translate,scale] motion-reduce:transition-none data-nested-dialog-open:translate-y-[calc(-50%+var(--dialog-stack-offset,0px))] data-nested-dialog-open:scale-(--dialog-stack-scale,1)";
