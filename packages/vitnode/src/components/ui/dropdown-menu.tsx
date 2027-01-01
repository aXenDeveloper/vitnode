import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { CaretRightIcon } from "@phosphor-icons/react/ssr";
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

/** A Base UI menu opened from a trigger button. */
function DropdownMenu({
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Root>) {
  return <MenuPrimitive.Root data-slot="dropdown-menu" {...props} />;
}

/** Renders menu content outside a clipping ancestor. */
function DropdownMenuPortal({
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Portal>) {
  return <MenuPrimitive.Portal data-slot="dropdown-menu-portal" {...props} />;
}

/** The element that opens the menu. */
function DropdownMenuTrigger({
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Trigger>) {
  return <MenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />;
}

// Each portal owns one highlight. Keyboard and touch keep Base UI's immediate
// row background, as do custom controls such as the segmented theme switcher.
const trackPointer = (highlight: HTMLSpanElement | null) => {
  const popup = highlight?.parentElement;
  if (!popup) return;

  let current: HTMLElement | undefined;
  const reset = () => {
    current?.removeAttribute("data-gliding");
    current = undefined;
    highlight.style.transitionProperty = "none";
    highlight.style.opacity = "0";
  };
  const move = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || !(event.target instanceof Element))
      return;
    const row = event.target.closest<HTMLElement>(
      '[data-slot^="dropdown-menu-"][role^="menuitem"]',
    );
    // Keep the previous position while crossing a separator or its margins.
    if (event.target === popup || event.target.closest('[role="separator"]'))
      return;
    if (row === current) return;
    if (
      !row ||
      row.hasAttribute("data-disabled") ||
      row.offsetParent !== popup
    ) {
      reset();
      return;
    }

    // Offsets are in the popup's scroll coordinates, even as it scales in.
    highlight.style.transitionProperty = current ? "" : "opacity";
    highlight.style.translate = `${row.offsetLeft}px ${row.offsetTop}px`;
    highlight.style.width = `${row.offsetWidth}px`;
    highlight.style.height = `${row.offsetHeight}px`;
    highlight.style.opacity = "1";
    highlight.dataset.variant = row.dataset.variant ?? "default";
    current?.removeAttribute("data-gliding");
    row.setAttribute("data-gliding", "");
    current = row;
  };

  popup.addEventListener("pointerover", move);
  popup.addEventListener("pointerleave", reset);
  popup.addEventListener("keydown", reset, true);
  return () => {
    reset();
    popup.removeEventListener("pointerover", move);
    popup.removeEventListener("pointerleave", reset);
    popup.removeEventListener("keydown", reset, true);
  };
};

type DropdownMenuContentProps = Pick<
  React.ComponentProps<typeof MenuPrimitive.Positioner>,
  "align" | "alignOffset" | "anchor" | "side" | "sideOffset"
> &
  React.ComponentProps<typeof MenuPrimitive.Popup>;

const MenuPopup = ({
  children,
  className,
  submenu = false,
  side = submenu ? "inline-end" : "bottom",
  sideOffset = submenu ? 0 : 4,
  align = "start",
  alignOffset = submenu ? -5 : 0,
  anchor,
  ...props
}: DropdownMenuContentProps & { submenu?: boolean }) => (
  <MenuPrimitive.Portal>
    <PopupExit />
    <MenuPrimitive.Positioner
      align={align}
      alignOffset={alignOffset}
      anchor={anchor}
      className="isolate z-50"
      side={side}
      sideOffset={sideOffset}
    >
      <MenuPrimitive.Popup
        className={cn(
          menuPopupClassName,
          "relative isolate scroll-py-1.25",
          submenu
            ? "transition-opacity data-ending-style:translate-none data-ending-style:scale-100 data-ending-style:duration-75 data-starting-style:translate-none data-starting-style:scale-100"
            : "w-(--anchor-width)",
          className,
        )}
        data-slot={
          submenu ? "dropdown-menu-sub-content" : "dropdown-menu-content"
        }
        {...props}
      >
        <span
          aria-hidden
          className="bg-accent data-[variant=destructive]:bg-destructive-soft ease-fluid pointer-events-none absolute top-0 left-0 -z-10 rounded-sm opacity-0 transition-[translate,background-color,opacity] duration-150 motion-reduce:transition-none"
          data-slot="dropdown-menu-highlight"
          ref={trackPointer}
        />
        {children}
      </MenuPrimitive.Popup>
    </MenuPrimitive.Positioner>
  </MenuPrimitive.Portal>
);

/** Opens below the trigger by default. Pointer highlights glide between rows. */
const DropdownMenuContent = (props: DropdownMenuContentProps) => (
  <MenuPopup {...props} />
);

/** Groups related actions or choices in the menu. */
function DropdownMenuGroup({
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Group>) {
  return <MenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />;
}

const dropdownRowClassName = `${menuRowClassName} data-gliding:data-highlighted:bg-transparent data-gliding:data-popup-open:bg-transparent`;

/**
 * One action. `variant` is `"default"` or `"destructive"`; `inset` indents it
 * to line up with items that have icons.
 */
function DropdownMenuItem({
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
        dropdownRowClassName,
        "group/dropdown-menu-item",
        variant === "destructive" && menuDestructiveClassName,
        className,
      )}
      data-inset={inset}
      data-slot="dropdown-menu-item"
      data-variant={variant}
      {...props}
    />
  );
}

const indicatorClassName =
  "pointer-events-none absolute start-2.5 grid size-4 place-items-center ease-fluid transition-[stroke-dashoffset,opacity] duration-150 data-unchecked:opacity-0 data-unchecked:[stroke-dashoffset:1] data-unchecked:duration-100 motion-reduce:transition-none";

const MenuCheck = () => (
  <svg
    aria-hidden
    fill="none"
    stroke="currentColor"
    strokeDasharray="1"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={2.5}
    viewBox="0 0 24 24"
  >
    <path d="M4 12l5 5 11-11" pathLength={1} />
  </svg>
);

/** Toggles an independent option with a check mark in the leading column. */
function DropdownMenuCheckboxItem({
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
        dropdownRowClassName,
        "ps-8.5 aria-checked:font-medium",
        className,
      )}
      data-inset={inset}
      data-slot="dropdown-menu-checkbox-item"
      {...props}
    >
      <MenuPrimitive.CheckboxItemIndicator
        className={indicatorClassName}
        data-slot="dropdown-menu-checkbox-item-indicator"
        keepMounted
      >
        <MenuCheck />
      </MenuPrimitive.CheckboxItemIndicator>
      {children}
    </MenuPrimitive.CheckboxItem>
  );
}

/** Holds a single selection shared by its radio items. */
function DropdownMenuRadioGroup({
  ...props
}: React.ComponentProps<typeof MenuPrimitive.RadioGroup>) {
  return (
    <MenuPrimitive.RadioGroup
      data-slot="dropdown-menu-radio-group"
      {...props}
    />
  );
}

/** Selects one value in its radio group. */
function DropdownMenuRadioItem({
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
        dropdownRowClassName,
        "ps-8.5 aria-checked:font-medium",
        className,
      )}
      data-inset={inset}
      data-slot="dropdown-menu-radio-item"
      {...props}
    >
      <MenuPrimitive.RadioItemIndicator
        className={indicatorClassName}
        data-slot="dropdown-menu-radio-item-indicator"
        keepMounted
      >
        <MenuCheck />
      </MenuPrimitive.RadioItemIndicator>
      {children}
    </MenuPrimitive.RadioItem>
  );
}

/**
 * A non-interactive heading for a group of items; `inset` indents it like an
 * item with an icon.
 */
function DropdownMenuLabel({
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
      data-slot="dropdown-menu-label"
      {...props}
    />
  );
}

/** A divider between items. */
function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Separator>) {
  return (
    <MenuPrimitive.Separator
      className={cn(menuSeparatorClassName, className)}
      data-slot="dropdown-menu-separator"
      {...props}
    />
  );
}

/** A keyboard shortcut hint at the item's end. */
function DropdownMenuShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(menuShortcutClassName, className)}
      data-slot="dropdown-menu-shortcut"
      {...props}
    />
  );
}

/** Connects a submenu trigger to its popup. */
function DropdownMenuSub({
  ...props
}: React.ComponentProps<typeof MenuPrimitive.SubmenuRoot>) {
  return <MenuPrimitive.SubmenuRoot data-slot="dropdown-menu-sub" {...props} />;
}

/** Opens the nested menu from a row in its parent. */
function DropdownMenuSubTrigger({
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
        dropdownRowClassName,
        "data-popup-open:bg-accent data-popup-open:text-accent-foreground data-popup-open:*:[svg]:text-accent-foreground",
        className,
      )}
      data-inset={inset}
      data-slot="dropdown-menu-sub-trigger"
      {...props}
    >
      {children}
      <CaretRightIcon aria-hidden className="ms-auto size-3.5 rtl:rotate-180" />
    </MenuPrimitive.SubmenuTrigger>
  );
}

/** Fades in beside the trigger, aligning the first row with it. */
const DropdownMenuSubContent = (props: DropdownMenuContentProps) => (
  <MenuPopup {...props} submenu />
);

export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
};
