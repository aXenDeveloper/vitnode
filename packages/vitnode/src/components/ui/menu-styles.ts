/** Shared edge and elevation for floating menus, pickers and popovers. */
export const popupSurfaceClassName =
  "bg-popover text-popover-foreground ring-border shadow-lg ring-1";

// A gentle curve keeps the fade visible through a short close. `ease-fluid`
// would hide most of the popup within its first two frames.
export const popupExitEaseClassName =
  "data-ending-style:ease-(--motion-ease-exit)";

/**
 * Shared motion of popups anchored to a trigger: they grow out of it and
 * leave the same way. Matching endpoints let a close reverse mid-flight.
 */
export const popupMotionClassName = `ease-fluid origin-(--transform-origin) transition-[opacity,scale,translate] duration-(--motion-popup-enter) data-ending-style:duration-(--motion-popup-exit) ${popupExitEaseClassName} data-[side=bottom]:[--popup-y:--spacing(-1)] data-[side=left]:[--popup-x:--spacing(1)] data-[side=right]:[--popup-x:--spacing(-1)] data-[side=top]:[--popup-y:--spacing(1)] data-ending-style:translate-x-(--popup-x,0px) data-ending-style:translate-y-(--popup-y,0px) data-ending-style:scale-96 data-ending-style:opacity-0 data-starting-style:translate-x-(--popup-x,0px) data-starting-style:translate-y-(--popup-y,0px) data-starting-style:scale-96 data-starting-style:opacity-0 starting:translate-x-(--popup-x,0px) starting:translate-y-(--popup-y,0px) starting:scale-96 starting:opacity-0 motion-reduce:transition-opacity motion-reduce:data-ending-style:translate-none motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:translate-none motion-reduce:data-starting-style:scale-100 motion-reduce:starting:translate-none motion-reduce:starting:scale-100`;

/**
 * Keep submenu placement and motion identical to the parent menu. Opening from
 * the keyboard and moving along a menubar are instant; closing always fades.
 */
export const menuPopupClassName = `${popupSurfaceClassName} ${popupMotionClassName} rounded-lg z-50 max-h-(--available-height) max-w-(--available-width) min-w-44 overflow-x-hidden overflow-y-auto overscroll-contain p-1.25 outline-none data-closed:overflow-hidden data-open:data-instant:transition-none data-[instant=group]:transition-none`;

/** The inset outline stays visible on the first and last rows of a scroller. */
export const menuRowClassName =
  "relative flex min-h-8.5 cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-sm wrap-anywhere select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground data-inset:ps-8.5 pointer-coarse:min-h-11 *:[svg]:text-muted-foreground data-highlighted:*:[svg]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

/** Keep both the action and its icon red while highlighted. */
export const menuDestructiveClassName =
  "text-destructive data-highlighted:bg-destructive-soft data-highlighted:text-destructive *:[svg]:text-destructive data-highlighted:*:[svg]:text-destructive";

/** Inset labels line up with the text after a 16px icon and an 8px gap. */
export const menuLabelClassName =
  "text-muted-foreground px-2.5 py-1.5 text-xs font-medium data-inset:ps-8.5";

export const menuShortcutClassName =
  "text-muted-foreground ms-auto shrink-0 ps-2 font-mono text-xs";

export const menuSeparatorClassName = "bg-border mx-1 my-1 h-px";
