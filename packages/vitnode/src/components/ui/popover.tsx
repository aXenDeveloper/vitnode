import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { cn } from "cn";
import React from "react";

import { popupMotionClassName, popupSurfaceClassName } from "./menu-styles";
import { PopupExit } from "./popup-exit";

/** A non-modal floating panel anchored to its trigger (Base UI `Popover`). */
function Popover({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} />;
}

/** The element that opens the {@link Popover}. */
function PopoverTrigger({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

/**
 * The popover's panel, portaled. Defaults: below the trigger, centered, 4px away.
 * It never outgrows the window: content that does not fit scrolls inside.
 */
function PopoverContent({
  className,
  side,
  sideOffset = 4,
  align = "center",
  alignOffset = 0,
  anchor,
  collisionAvoidance,
  ...props
}: Pick<
  React.ComponentProps<typeof PopoverPrimitive.Positioner>,
  | "align"
  | "alignOffset"
  | "anchor"
  | "collisionAvoidance"
  | "side"
  | "sideOffset"
> &
  React.ComponentProps<typeof PopoverPrimitive.Popup>) {
  return (
    <PopoverPrimitive.Portal>
      <PopupExit />
      <PopoverPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        className="isolate z-50"
        collisionAvoidance={collisionAvoidance}
        side={side}
        sideOffset={sideOffset}
      >
        <PopoverPrimitive.Popup
          className={cn(
            popupSurfaceClassName,
            popupMotionClassName,
            "z-50 flex max-h-(--available-height) w-72 max-w-(--available-width) flex-col gap-4 overflow-y-auto overscroll-contain rounded-xl p-4 text-sm wrap-anywhere outline-hidden",
            className,
          )}
          data-slot="popover-content"
          {...props}
        />
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}

/** Groups a {@link PopoverTitle} and {@link PopoverDescription}. */
function PopoverHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col gap-0.5 text-sm", className)}
      data-slot="popover-header"
      {...props}
    />
  );
}

/** The popover's accessible title. */
function PopoverTitle({
  className,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Title>) {
  return (
    <PopoverPrimitive.Title
      className={cn("font-medium text-balance", className)}
      data-slot="popover-title"
      {...props}
    />
  );
}

/** The popover's accessible description, muted. */
function PopoverDescription({
  className,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Description>) {
  return (
    <PopoverPrimitive.Description
      className={cn(
        "text-muted-foreground leading-relaxed text-pretty",
        className,
      )}
      data-slot="popover-description"
      {...props}
    />
  );
}

export {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
};
