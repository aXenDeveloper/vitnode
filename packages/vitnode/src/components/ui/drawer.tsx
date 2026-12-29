import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { cn } from "cn";
import React from "react";

import { modalScrimClassName } from "@/components/ui/modal-scrim";

type DrawerDirection = "bottom" | "left" | "right" | "top";

const SWIPE_DIRECTION = {
  bottom: "down",
  left: "left",
  right: "right",
  top: "up",
} as const satisfies Record<
  DrawerDirection,
  DrawerPrimitive.Root.Props["swipeDirection"]
>;

const asChildProps = (
  asChild: boolean | undefined,
  children: React.ReactNode,
) =>
  asChild && React.isValidElement<Record<string, unknown>>(children)
    ? { render: children }
    : { children };

/**
 * A Base UI drawer that slides in from an edge and can be swiped closed.
 * `direction` is `"bottom"` (default), `"top"`, `"left"` or `"right"`.
 */
function Drawer({
  direction = "bottom",
  indent = direction === "bottom",
  ...props
}: Omit<DrawerPrimitive.Root.Props, "swipeDirection"> & {
  direction?: DrawerDirection;
  /**
   * Shrinks the page behind the drawer while it is open, following the
   * swipe, like an iOS sheet. Needs a `DrawerIndent` around the page (the
   * public theme layout has one); without it nothing changes. Defaults to
   * `true` for bottom drawers and `false` for the other directions.
   */
  indent?: boolean;
}) {
  const root = (
    <DrawerPrimitive.Root
      swipeDirection={SWIPE_DIRECTION[direction]}
      {...props}
    />
  );

  return indent ? (
    root
  ) : (
    <DrawerPrimitive.Provider>{root}</DrawerPrimitive.Provider>
  );
}

/**
 * The element that opens the drawer. `asChild` renders your child element as
 * the trigger instead of a button.
 */
function DrawerTrigger({
  asChild,
  children,
  ...props
}: DrawerPrimitive.Trigger.Props & { asChild?: boolean }) {
  return (
    <DrawerPrimitive.Trigger
      data-slot="drawer-trigger"
      {...props}
      {...asChildProps(asChild, children)}
    />
  );
}

function DrawerPortal({ ...props }: DrawerPrimitive.Portal.Props) {
  return <DrawerPrimitive.Portal data-slot="drawer-portal" {...props} />;
}

/**
 * An element that closes the drawer. `asChild` renders your child element
 * instead of a button.
 */
function DrawerClose({
  asChild,
  children,
  ...props
}: DrawerPrimitive.Close.Props & { asChild?: boolean }) {
  return (
    <DrawerPrimitive.Close
      data-slot="drawer-close"
      {...props}
      {...asChildProps(asChild, children)}
    />
  );
}

function DrawerOverlay({
  className,
  ...props
}: DrawerPrimitive.Backdrop.Props) {
  return (
    <DrawerPrimitive.Backdrop
      className={cn(
        modalScrimClassName,
        "opacity-[calc(1-var(--drawer-swipe-progress,0))] duration-(--motion-sheet-enter) data-ending-style:duration-[calc(var(--drawer-swipe-strength,1)*var(--motion-sheet-exit))] data-swiping:duration-0",
        className,
      )}
      data-slot="drawer-overlay"
      {...props}
    />
  );
}

/**
 * The drawer panel, rendered in a portal over a scrim, with a decorative drag
 * handle on bottom drawers.
 */
function DrawerContent({
  className,
  children,
  handle = true,
  ...props
}: DrawerPrimitive.Popup.Props & {
  /**
   * Renders the drag handle row above `children` on bottom drawers. Turn it
   * off to let content such as a cover image reach the top edge and draw your
   * own handle over it. Defaults to `true`.
   */
  handle?: boolean;
}) {
  return (
    <DrawerPortal>
      <DrawerOverlay />
      <DrawerPrimitive.Viewport className="fixed inset-0 z-50 flex">
        <DrawerPrimitive.Popup
          className={cn(
            "group/drawer-content bg-popover text-popover-foreground ease-fluid relative flex min-w-0 flex-col text-sm shadow-lg transition-[translate] duration-(--motion-sheet-enter) outline-none after:absolute after:bg-inherit data-ending-style:duration-[calc(var(--drawer-swipe-strength,1)*var(--motion-sheet-exit))] data-swiping:duration-0 data-swiping:select-none motion-reduce:transition-none",
            "data-[swipe-direction=down]:max-h-4/5 data-[swipe-direction=down]:w-full data-[swipe-direction=down]:translate-y-[calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y,0px))] data-[swipe-direction=down]:self-end data-[swipe-direction=down]:rounded-t-xl data-[swipe-direction=down]:border-t data-[swipe-direction=down]:after:inset-x-0 data-[swipe-direction=down]:after:top-full data-[swipe-direction=down]:after:h-12 data-[swipe-direction=down]:data-ending-style:translate-y-full data-[swipe-direction=down]:data-starting-style:translate-y-full data-[swipe-direction=down]:starting:translate-y-full",
            "data-[swipe-direction=up]:max-h-4/5 data-[swipe-direction=up]:w-full data-[swipe-direction=up]:translate-y-(--drawer-swipe-movement-y) data-[swipe-direction=up]:self-start data-[swipe-direction=up]:rounded-b-xl data-[swipe-direction=up]:border-b data-[swipe-direction=up]:after:inset-x-0 data-[swipe-direction=up]:after:bottom-full data-[swipe-direction=up]:after:h-12 data-[swipe-direction=up]:data-ending-style:-translate-y-full data-[swipe-direction=up]:data-starting-style:-translate-y-full data-[swipe-direction=up]:starting:-translate-y-full",
            "data-[swipe-direction=left]:mr-auto data-[swipe-direction=left]:h-full data-[swipe-direction=left]:w-3/4 data-[swipe-direction=left]:translate-x-(--drawer-swipe-movement-x) data-[swipe-direction=left]:rounded-r-xl data-[swipe-direction=left]:border-r data-[swipe-direction=left]:after:inset-y-0 data-[swipe-direction=left]:after:right-full data-[swipe-direction=left]:after:w-12 data-[swipe-direction=left]:data-ending-style:-translate-x-full data-[swipe-direction=left]:data-starting-style:-translate-x-full data-[swipe-direction=left]:sm:max-w-sm data-[swipe-direction=left]:starting:-translate-x-full",
            "data-[swipe-direction=right]:ml-auto data-[swipe-direction=right]:h-full data-[swipe-direction=right]:w-3/4 data-[swipe-direction=right]:translate-x-(--drawer-swipe-movement-x) data-[swipe-direction=right]:rounded-l-xl data-[swipe-direction=right]:border-l data-[swipe-direction=right]:after:inset-y-0 data-[swipe-direction=right]:after:left-full data-[swipe-direction=right]:after:w-12 data-[swipe-direction=right]:data-ending-style:translate-x-full data-[swipe-direction=right]:data-starting-style:translate-x-full data-[swipe-direction=right]:sm:max-w-sm data-[swipe-direction=right]:starting:translate-x-full",
            className,
          )}
          data-slot="drawer-content"
          {...props}
        >
          {handle ? (
            <div
              aria-hidden="true"
              className="bg-muted-foreground/30 mx-auto mt-2 hidden h-1 w-10 shrink-0 rounded-full group-data-[swipe-direction=down]/drawer-content:block"
              data-slot="drawer-handle"
            />
          ) : null}
          {/* Mouse presses inside `Drawer.Content` don't start a swipe. Without it
              the popup captures the pointer on press, so clicks never reach links
              and buttons; the handle stays outside and still drags. */}
          <DrawerPrimitive.Content className="contents">
            {children}
          </DrawerPrimitive.Content>
        </DrawerPrimitive.Popup>
      </DrawerPrimitive.Viewport>
    </DrawerPortal>
  );
}

/** Holds the title and description. */
function DrawerHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 p-4 group-data-[swipe-direction=down]/drawer-content:text-center group-data-[swipe-direction=up]/drawer-content:text-center md:text-start",
        className,
      )}
      data-slot="drawer-header"
      {...props}
    />
  );
}

/** Holds the drawer's actions. */
function DrawerFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "mt-auto flex min-w-0 flex-col gap-2 p-4 pb-[max(--spacing(4),env(safe-area-inset-bottom))] [&>button]:h-auto [&>button]:min-h-10 [&>button]:py-2 [&>button]:wrap-anywhere [&>button]:whitespace-normal",
        className,
      )}
      data-slot="drawer-footer"
      {...props}
    />
  );
}

/** The drawer's accessible description. */
function DrawerDescription({
  className,
  ...props
}: DrawerPrimitive.Description.Props) {
  return (
    <DrawerPrimitive.Description
      className={cn(
        "text-muted-foreground text-sm leading-relaxed text-pretty wrap-anywhere",
        className,
      )}
      data-slot="drawer-description"
      {...props}
    />
  );
}

export {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerOverlay,
  DrawerPortal,
  DrawerTrigger,
};

export { DrawerIndent } from "./drawer-indent";
export { DrawerTitle } from "./drawer-title";
