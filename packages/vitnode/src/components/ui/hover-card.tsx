import { PreviewCard as PreviewCardPrimitive } from "@base-ui/react/preview-card";
import { cn } from "cn";
import React from "react";

import { AutoHeight } from "./auto-height";
import { popupMotionClassName, popupSurfaceClassName } from "./menu-styles";
import { PopupExit } from "./popup-exit";

/**
 * Connects one `HoverCard` to triggers rendered anywhere else in the tree, so
 * a list of many triggers shares a single card instead of mounting one per
 * item. Pass it to the card's `handle` and to every `HoverCardTrigger` that
 * opens it; each trigger's `payload` reaches the card's render-function
 * children. Its `open(triggerId)` and `close()` methods only work while that
 * card is mounted.
 */
type HoverCardHandle<Payload> = PreviewCardPrimitive.Handle<Payload>;

/**
 * Creates a `HoverCardHandle`. Type the payload the triggers send with the
 * type argument.
 *
 * @example
 * ```tsx
 * import {
 *   createHoverCardHandle,
 *   HoverCard,
 *   HoverCardContent,
 *   HoverCardTrigger,
 * } from "@vitnode/core/components/ui/hover-card";
 *
 * const tagCard = createHoverCardHandle<{ tag: string }>();
 *
 * <HoverCardTrigger handle={tagCard} href="/tags/react" payload={{ tag: "react" }}>
 *   #react
 * </HoverCardTrigger>;
 *
 * <HoverCard handle={tagCard}>
 *   {({ payload }) => <HoverCardContent>{payload?.tag}</HoverCardContent>}
 * </HoverCard>;
 * ```
 */
const createHoverCardHandle = <Payload,>(): HoverCardHandle<Payload> =>
  PreviewCardPrimitive.createHandle<Payload>();

/**
 * A Base UI preview card that opens while its trigger is hovered or focused.
 * With a `handle` it also opens from detached triggers, and its children may
 * be a function of the active trigger's `payload`.
 */
function HoverCard<Payload>(props: PreviewCardPrimitive.Root.Props<Payload>) {
  return <PreviewCardPrimitive.Root data-slot="hover-card" {...props} />;
}

/**
 * The element that opens the card. Inside a `HoverCard` it needs no `handle`;
 * outside one, pass the card's `handle` and the `payload` it should render.
 */
function HoverCardTrigger<Payload>(
  props: PreviewCardPrimitive.Trigger.Props<Payload> &
    React.RefAttributes<HTMLElement>,
) {
  return (
    <PreviewCardPrimitive.Trigger data-slot="hover-card-trigger" {...props} />
  );
}

/**
 * Opens 8px below the start of the trigger and flips to stay on screen.
 * Override the default width with a width utility. The available space
 * bounds the popup and taller previews scroll within it.
 */
function HoverCardContent({
  className,
  side,
  sideOffset = 8,
  align = "start",
  alignOffset = 0,
  anchor,
  ...props
}: Pick<
  React.ComponentProps<typeof PreviewCardPrimitive.Positioner>,
  "align" | "alignOffset" | "anchor" | "side" | "sideOffset"
> &
  React.ComponentProps<typeof PreviewCardPrimitive.Popup>) {
  return (
    <PreviewCardPrimitive.Portal>
      <PopupExit />
      <PreviewCardPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        className="ease-fluid isolate z-50 h-(--positioner-height,auto) w-(--positioner-width,auto) transition-none duration-250 motion-safe:has-data-transitioning:transition-[top,right,bottom,left]"
        collisionPadding={8}
        side={side}
        sideOffset={sideOffset}
      >
        <PreviewCardPrimitive.Popup
          // While Base UI measures the card, `--available-width` is
          // `max-content`. `min()` makes that invalid, so the cap is dropped; a
          // bare `var()` would shrink the measured width to the text and the
          // card would be positioned as if it were narrower than it is.
          className={cn(
            popupSurfaceClassName,
            popupMotionClassName,
            "no-scrollbar h-(--popup-height,auto) max-h-(--available-height) w-80 max-w-[min(var(--available-width),100vw)] overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl p-4 text-start text-sm wrap-anywhere outline-hidden has-data-[slot=hover-card-viewport]:h-auto data-open:data-instant:transition-none",
            className,
          )}
          data-slot="hover-card-content"
          {...props}
        />
      </PreviewCardPrimitive.Positioner>
    </PreviewCardPrimitive.Portal>
  );
}

/**
 * Wraps the content of a card shared by several triggers so switching between
 * them cross-fades the old content into the new one, nudged from the side the
 * new trigger sits on, while the card glides to it. The card also eases to a
 * new height whenever its content resizes, such as when a preview loads.
 * Without it the content swaps instantly. Motion is skipped under
 * `prefers-reduced-motion`.
 */
function HoverCardViewport({
  className,
  ...props
}: React.ComponentProps<typeof PreviewCardPrimitive.Viewport>) {
  return (
    <AutoHeight>
      <PreviewCardPrimitive.Viewport
        className={cn(
          "*:ease-fluid relative *:transition-[opacity,translate] *:duration-250 *:data-ending-style:opacity-0 *:data-ending-style:duration-150 *:data-ending-style:ease-(--motion-ease-exit) *:data-previous:start-0 *:data-previous:top-0 *:data-previous:w-full *:data-starting-style:opacity-0 data-[activation-direction~=down]:*:data-ending-style:-translate-y-2 data-[activation-direction~=down]:*:data-starting-style:translate-y-2 data-[activation-direction~=left]:*:data-ending-style:translate-x-2 data-[activation-direction~=left]:*:data-starting-style:-translate-x-2 data-[activation-direction~=right]:*:data-ending-style:-translate-x-2 data-[activation-direction~=right]:*:data-starting-style:translate-x-2 data-[activation-direction~=up]:*:data-ending-style:translate-y-2 data-[activation-direction~=up]:*:data-starting-style:-translate-y-2 motion-reduce:*:transition-none",
          className,
        )}
        data-slot="hover-card-viewport"
        {...props}
      />
    </AutoHeight>
  );
}

export type { HoverCardHandle };
export {
  createHoverCardHandle,
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  HoverCardViewport,
};
