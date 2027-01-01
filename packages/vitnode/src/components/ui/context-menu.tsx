import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu";
import { CaretRightIcon, CheckIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import {
  menuDestructiveClassName,
  menuLabelClassName,
  menuPopupClassName,
  menuRowClassName,
  menuSeparatorClassName,
  menuShortcutClassName,
} from "./menu-styles";
import { PopupExit } from "./popup-exit";

// A contextmenu event has detail 0 even for a mouse. Base UI consequently
// marks pointer opens as instant clicks, just like keyboard activations.
const PointerOpen = React.createContext(false);

/** A Base UI menu opened by right-click, long-press or Shift+F10. */
function ContextMenu({
  onOpenChange,
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.Root>) {
  const [pointerOpen, setPointerOpen] = React.useState(false);
  return (
    <PointerOpen.Provider value={pointerOpen}>
      <ContextMenuPrimitive.Root
        data-slot="context-menu"
        onOpenChange={(open, details) => {
          onOpenChange?.(open, details);
          if (!open || details.isCanceled) return;
          const { event } = details;
          setPointerOpen(
            event.type === "touchstart" ||
              (event instanceof MouseEvent &&
                (event.button === 2 || event.ctrlKey)),
          );
        }}
        {...props}
      />
    </PointerOpen.Provider>
  );
}

/** Right-click or long-press this area. Add `tabIndex={0}` for Shift+F10 on a plain trigger. */
function ContextMenuTrigger({
  className,
  onKeyDown,
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.Trigger>) {
  return (
    <ContextMenuPrimitive.Trigger
      className={cn(
        "focus-visible:outline-ring select-none focus-visible:outline-2 focus-visible:outline-offset-2",
        className,
      )}
      data-slot="context-menu-trigger"
      onKeyDown={event => {
        onKeyDown?.(event);
        if (
          event.defaultPrevented ||
          event.target !== event.currentTarget ||
          !(
            event.key === "ContextMenu" ||
            (event.shiftKey && event.key === "F10")
          )
        )
          return;

        // Route the shortcut through the same virtual anchor as a right-click.
        const { left, bottom } = event.currentTarget.getBoundingClientRect();
        const handled = !event.currentTarget.dispatchEvent(
          new MouseEvent("contextmenu", {
            bubbles: true,
            cancelable: true,
            clientX: left,
            clientY: bottom,
          }),
        );
        if (handled) event.preventDefault();
      }}
      {...props}
    />
  );
}

/** A semantic group of related actions. */
function ContextMenuGroup({
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.Group>) {
  return (
    <ContextMenuPrimitive.Group data-slot="context-menu-group" {...props} />
  );
}

/** Renders menu content outside its parent layout. */
function ContextMenuPortal({
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.Portal>) {
  return (
    <ContextMenuPrimitive.Portal data-slot="context-menu-portal" {...props} />
  );
}

/** Pairs a submenu trigger with its nested menu. */
function ContextMenuSub({
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.SubmenuRoot>) {
  return (
    <ContextMenuPrimitive.SubmenuRoot data-slot="context-menu-sub" {...props} />
  );
}

/** Groups mutually exclusive choices by value. */
function ContextMenuRadioGroup({
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.RadioGroup>) {
  return (
    <ContextMenuPrimitive.RadioGroup
      data-slot="context-menu-radio-group"
      {...props}
    />
  );
}

type PopupProps = React.ComponentProps<typeof ContextMenuPrimitive.Popup>;
type ContentProps = Pick<
  React.ComponentProps<typeof ContextMenuPrimitive.Positioner>,
  "align" | "alignOffset" | "anchor" | "side" | "sideOffset"
> &
  PopupProps;

// Mount inside the portal so a new menu never glides from a previous selection.
const ContextMenuPopup = ({
  children,
  className,
  onKeyDownCapture,
  onPointerLeave,
  onPointerOver,
  ...props
}: PopupProps) => {
  const pointerOpen = React.useContext(PointerOpen);
  const [highlight, setHighlight] = React.useState<{
    destructive: boolean;
    height: number;
    top: number;
  }>();

  return (
    <ContextMenuPrimitive.Popup
      {...props}
      className={cn(
        menuPopupClassName,
        "relative isolate",
        pointerOpen &&
          "motion-safe:data-open:data-[instant=click]:transition-[opacity,scale,translate]",
        highlight &&
          "[&_[data-highlighted]]:bg-transparent [&_[data-popup-open]]:bg-transparent",
        className,
      )}
      onKeyDownCapture={event => {
        setHighlight(undefined);
        onKeyDownCapture?.(event);
      }}
      onPointerLeave={event => {
        setHighlight(undefined);
        onPointerLeave?.(event);
      }}
      onPointerOver={event => {
        onPointerOver?.(event);
        if (event.pointerType !== "mouse" || !(event.target instanceof Element))
          return;
        // Events from a portalled submenu also bubble through its parent.
        if (!event.currentTarget.contains(event.target)) return;
        const row = event.target.closest<HTMLElement>('[role^="menuitem"]');
        if (!row || row.hasAttribute("data-disabled")) {
          setHighlight(undefined);
          return;
        }
        setHighlight({
          destructive: row.dataset.variant === "destructive",
          height: row.offsetHeight,
          top: row.offsetTop,
        });
      }}
    >
      {highlight && (
        <span
          aria-hidden
          className={cn(
            "ease-fluid pointer-events-none absolute inset-x-1.25 top-0 -z-10 rounded-sm transition-[translate,background-color] duration-150 motion-reduce:transition-none",
            highlight.destructive ? "bg-destructive-soft" : "bg-accent",
          )}
          data-slot="context-menu-highlight"
          style={{
            height: highlight.height,
            translate: `0 ${highlight.top}px`,
          }}
        />
      )}
      {children}
    </ContextMenuPrimitive.Popup>
  );
};

/** The menu popup, rendered in a portal at the pointer or focused trigger. */
function ContextMenuContent({
  align = "start",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 4,
  anchor,
  ...props
}: ContentProps) {
  return (
    <ContextMenuPrimitive.Portal>
      <PopupExit />
      <ContextMenuPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        className="isolate z-50 outline-none"
        side={side}
        sideOffset={sideOffset}
      >
        <ContextMenuPopup data-slot="context-menu-content" {...props} />
      </ContextMenuPrimitive.Positioner>
    </ContextMenuPrimitive.Portal>
  );
}

/**
 * One action. `variant` is `"default"` or `"destructive"`; `inset` indents it
 * to line up with items that have icons.
 */
function ContextMenuItem({
  className,
  inset,
  variant = "default",
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.Item> & {
  inset?: boolean;
  variant?: "default" | "destructive";
}) {
  return (
    <ContextMenuPrimitive.Item
      className={cn(
        menuRowClassName,
        "group/context-menu-item",
        variant === "destructive" && menuDestructiveClassName,
        className,
      )}
      data-inset={inset ? "" : undefined}
      data-slot="context-menu-item"
      data-variant={variant}
      {...props}
    />
  );
}

/** Opens the nested menu on hover, click or arrow-key navigation. */
function ContextMenuSubTrigger({
  className,
  inset,
  children,
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.SubmenuTrigger> & {
  inset?: boolean;
}) {
  return (
    <ContextMenuPrimitive.SubmenuTrigger
      className={cn(
        menuRowClassName,
        "data-popup-open:bg-accent data-popup-open:text-accent-foreground data-popup-open:*:[svg]:text-accent-foreground",
        className,
      )}
      data-inset={inset ? "" : undefined}
      data-slot="context-menu-sub-trigger"
      {...props}
    >
      {children}
      <CaretRightIcon aria-hidden className="ms-auto size-3.5 rtl:rotate-180" />
    </ContextMenuPrimitive.SubmenuTrigger>
  );
}

/** Opens toward the inline end, aligning the first row with the trigger. */
function ContextMenuSubContent(props: ContentProps) {
  return (
    <ContextMenuContent
      alignOffset={-5}
      data-slot="context-menu-sub-content"
      side="inline-end"
      sideOffset={0}
      {...props}
    />
  );
}

const indicatorClassName =
  "ease-fluid pointer-events-none ms-auto flex size-4 shrink-0 items-center justify-center transition-[opacity,scale] duration-150 motion-safe:data-unchecked:scale-97 data-unchecked:opacity-0 data-unchecked:duration-100 motion-reduce:transition-opacity";

/** An independent toggle with a trailing check mark. */
function ContextMenuCheckboxItem({
  className,
  children,
  checked,
  inset,
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.CheckboxItem> & {
  inset?: boolean;
}) {
  return (
    <ContextMenuPrimitive.CheckboxItem
      checked={checked}
      className={cn(menuRowClassName, className)}
      data-inset={inset ? "" : undefined}
      data-slot="context-menu-checkbox-item"
      {...props}
    >
      {children}
      <ContextMenuPrimitive.CheckboxItemIndicator
        className={indicatorClassName}
        data-slot="context-menu-checkbox-item-indicator"
        keepMounted
      >
        <CheckIcon aria-hidden />
      </ContextMenuPrimitive.CheckboxItemIndicator>
    </ContextMenuPrimitive.CheckboxItem>
  );
}

/** One choice in a radio group, with a trailing check mark. */
function ContextMenuRadioItem({
  className,
  children,
  inset,
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.RadioItem> & {
  inset?: boolean;
}) {
  return (
    <ContextMenuPrimitive.RadioItem
      className={cn(menuRowClassName, className)}
      data-inset={inset ? "" : undefined}
      data-slot="context-menu-radio-item"
      {...props}
    >
      {children}
      <ContextMenuPrimitive.RadioItemIndicator
        className={indicatorClassName}
        data-slot="context-menu-radio-item-indicator"
        keepMounted
      >
        <CheckIcon aria-hidden />
      </ContextMenuPrimitive.RadioItemIndicator>
    </ContextMenuPrimitive.RadioItem>
  );
}

/** A non-interactive section heading. Use `inset` to align it with icon labels. */
function ContextMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<"div"> & {
  inset?: boolean;
}) {
  return (
    <div
      className={cn(menuLabelClassName, className)}
      data-inset={inset ? "" : undefined}
      data-slot="context-menu-label"
      {...props}
    />
  );
}

/** A divider between items. */
function ContextMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.Separator>) {
  return (
    <ContextMenuPrimitive.Separator
      className={cn(menuSeparatorClassName, className)}
      data-slot="context-menu-separator"
      {...props}
    />
  );
}

/** A keyboard shortcut hint at the item's end. */
function ContextMenuShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(menuShortcutClassName, className)}
      data-slot="context-menu-shortcut"
      {...props}
    />
  );
}

export {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuPortal,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
};
