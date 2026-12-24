import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { Menubar as MenubarPrimitive } from "@base-ui/react/menubar";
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
import { MovingHighlight } from "./moving-highlight";

const triggerSelector = '[data-slot="menubar-trigger"]:not([data-disabled])';

const popupOf = (trigger: Element | null) => {
  const id = trigger?.getAttribute("aria-controls");
  return id ? document.getElementById(id) : null;
};

// The two menus are independent portals. Capture the old popup before Base UI
// switches triggers, then carry its live position over to the new popup.
const glidePopup = (event: React.PointerEvent) => {
  if (event.pointerType === "touch" || !(event.target instanceof Element))
    return;
  const trigger = event.target.closest(triggerSelector);
  const bar = event.currentTarget;
  if (
    !trigger ||
    !bar.contains(trigger) ||
    trigger.hasAttribute("data-popup-open")
  )
    return;
  const current = popupOf(
    bar.querySelector(`${triggerSelector}[data-popup-open]`),
  );
  if (!current || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    return;

  const from = current.getBoundingClientRect();
  const change = new MutationObserver(() => {
    const popup = popupOf(trigger);
    if (!popup || !popup.hasAttribute("data-open")) return;
    const positioner = popup.parentElement;
    if (positioner && !positioner.style.transform) {
      change.observe(positioner, { attributeFilter: ["style"] });
      return;
    }
    change.disconnect();
    const to = popup.getBoundingClientRect();
    if (!to.width || !to.height) return;
    popup.animate(
      [
        { translate: `${from.left - to.left}px ${from.top - to.top}px` },
        { translate: "0px 0px" },
      ],
      { duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  });
  change.observe(trigger, {
    attributeFilter: ["aria-controls", "data-popup-open"],
  });
  // A cancelled or controlled trigger may never open.
  requestAnimationFrame(() => change.disconnect());
};

/** A horizontal bar of menus, like a desktop app's File / Edit / View. */
function Menubar({
  children,
  className,
  onPointerOverCapture,
  ...props
}: React.ComponentProps<typeof MenubarPrimitive>) {
  return (
    <MenubarPrimitive
      className={cn(
        "bg-card text-card-foreground relative isolate flex h-9 items-center gap-0.5 rounded-md border p-1 shadow-xs",
        className,
      )}
      data-slot="menubar"
      onPointerOverCapture={event => {
        onPointerOverCapture?.(event);
        if (!event.defaultPrevented) glidePopup(event);
      }}
      {...props}
    >
      <MovingHighlight
        className="bg-accent rounded-sm"
        hover={triggerSelector}
        selected={`${triggerSelector}[data-popup-open]`}
        slot="menubar-highlight"
      />
      {children}
    </MenubarPrimitive>
  );
}

/** One menu in a {@link Menubar}: wraps its trigger and content. */
function MenubarMenu({
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Root>) {
  return <MenuPrimitive.Root data-slot="menubar-menu" {...props} />;
}

function MenubarGroup({
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Group>) {
  return <MenuPrimitive.Group data-slot="menubar-group" {...props} />;
}

function MenubarPortal({
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Portal>) {
  return <MenuPrimitive.Portal data-slot="menubar-portal" {...props} />;
}

function MenubarRadioGroup({
  ...props
}: React.ComponentProps<typeof MenuPrimitive.RadioGroup>) {
  return (
    <MenuPrimitive.RadioGroup data-slot="menubar-radio-group" {...props} />
  );
}

/** The button that opens a {@link MenubarMenu}. */
function MenubarTrigger({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Trigger>) {
  return (
    <MenuPrimitive.Trigger
      className={cn(
        "hover:text-accent-foreground data-popup-open:text-accent-foreground focus-visible:outline-ring relative flex cursor-pointer items-center rounded-sm px-2 py-1 text-sm font-medium select-none focus-visible:outline-2 focus-visible:-outline-offset-2 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2",
        className,
      )}
      data-slot="menubar-trigger"
      {...props}
    />
  );
}

/**
 * The menu's popup, portaled. Opens below the trigger, start-aligned, 8px away.
 */
function MenubarContent({
  className,
  align = "start",
  alignOffset = -4,
  side = "bottom",
  sideOffset = 8,
  anchor,
  ...props
}: Pick<
  React.ComponentProps<typeof MenuPrimitive.Positioner>,
  "align" | "alignOffset" | "anchor" | "side" | "sideOffset"
> &
  React.ComponentProps<typeof MenuPrimitive.Popup>) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        className="isolate z-50 outline-none"
        side={side}
        sideOffset={sideOffset}
      >
        <MenuPrimitive.Popup
          className={cn(
            menuPopupClassName,
            "data-[instant=group]:data-starting-style:scale-100 data-[instant=group]:data-starting-style:opacity-100",
            className,
          )}
          data-slot="menubar-content"
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

/**
 * A menu entry. `variant="destructive"` colors it for a dangerous action;
 * `inset` indents it to line up with checkbox and radio items.
 */
function MenubarItem({
  className,
  inset,
  variant = "default",
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Item> & {
  inset?: boolean;
  variant?: "default" | "destructive";
}) {
  return (
    <MenuPrimitive.Item
      className={cn(
        menuRowClassName,
        "group/menubar-item",
        variant === "destructive" && menuDestructiveClassName,
        className,
      )}
      data-inset={inset}
      data-slot="menubar-item"
      data-variant={variant}
      {...props}
    />
  );
}

function MenubarCheckboxItem({
  className,
  children,
  checked,
  inset,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.CheckboxItem> & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.CheckboxItem
      checked={checked}
      className={cn(
        menuRowClassName,
        "ps-8.5 aria-checked:font-medium",
        className,
      )}
      data-inset={inset}
      data-slot="menubar-checkbox-item"
      {...props}
    >
      <span
        className="pointer-events-none absolute start-2.5 flex size-4 items-center justify-center"
        data-slot="menubar-checkbox-item-indicator"
      >
        <MenuPrimitive.CheckboxItemIndicator>
          <CheckIcon aria-hidden />
        </MenuPrimitive.CheckboxItemIndicator>
      </span>
      {children}
    </MenuPrimitive.CheckboxItem>
  );
}

function MenubarRadioItem({
  className,
  children,
  inset,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.RadioItem> & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.RadioItem
      className={cn(
        menuRowClassName,
        "ps-8.5 aria-checked:font-medium",
        className,
      )}
      data-inset={inset}
      data-slot="menubar-radio-item"
      {...props}
    >
      <span
        className="pointer-events-none absolute start-2.5 flex size-4 items-center justify-center"
        data-slot="menubar-radio-item-indicator"
      >
        <MenuPrimitive.RadioItemIndicator>
          <CheckIcon aria-hidden />
        </MenuPrimitive.RadioItemIndicator>
      </span>
      {children}
    </MenuPrimitive.RadioItem>
  );
}

function MenubarLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<"div"> & {
  inset?: boolean;
}) {
  return (
    <div
      className={cn(menuLabelClassName, className)}
      data-inset={inset}
      data-slot="menubar-label"
      {...props}
    />
  );
}

/** A line between groups of menu items. */
function MenubarSeparator({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Separator>) {
  return (
    <MenuPrimitive.Separator
      className={cn(menuSeparatorClassName, className)}
      data-slot="menubar-separator"
      {...props}
    />
  );
}

/** A keyboard shortcut hint at the end of a {@link MenubarItem}. */
function MenubarShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(menuShortcutClassName, className)}
      data-slot="menubar-shortcut"
      {...props}
    />
  );
}

function MenubarSub({
  ...props
}: React.ComponentProps<typeof MenuPrimitive.SubmenuRoot>) {
  return <MenuPrimitive.SubmenuRoot data-slot="menubar-sub" {...props} />;
}

function MenubarSubTrigger({
  className,
  inset,
  children,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.SubmenuTrigger> & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.SubmenuTrigger
      className={cn(
        menuRowClassName,
        "data-popup-open:bg-accent data-popup-open:text-accent-foreground data-popup-open:*:[svg]:text-accent-foreground",
        className,
      )}
      data-inset={inset}
      data-slot="menubar-sub-trigger"
      {...props}
    >
      {children}
      <CaretRightIcon aria-hidden className="ms-auto size-3.5 rtl:rotate-180" />
    </MenuPrimitive.SubmenuTrigger>
  );
}

function MenubarSubContent({
  className,
  align = "start",
  alignOffset = -4,
  side = "right",
  sideOffset = 0,
  anchor,
  ...props
}: Pick<
  React.ComponentProps<typeof MenuPrimitive.Positioner>,
  "align" | "alignOffset" | "anchor" | "side" | "sideOffset"
> &
  React.ComponentProps<typeof MenuPrimitive.Popup>) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        className="isolate z-50 outline-none"
        side={side}
        sideOffset={sideOffset}
      >
        <MenuPrimitive.Popup
          className={cn(menuPopupClassName, className)}
          data-slot="menubar-sub-content"
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

export {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarGroup,
  MenubarItem,
  MenubarLabel,
  MenubarMenu,
  MenubarPortal,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarShortcut,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
};
