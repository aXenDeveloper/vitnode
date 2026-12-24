import { CheckIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import { Command as CommandPrimitive } from "cmdk";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import {
  commandBar,
  commandFrame,
  commandPanel,
  commandPosition,
  commandResults,
  commandRow,
} from "./command-styles";
import { menuSeparatorClassName, menuShortcutClassName } from "./menu-styles";

/** A `cmdk` command menu: a filterable list of actions. */
function Command({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      className={cn(
        commandPanel,
        "w-full in-data-[slot=popover-content]:rounded-none in-data-[slot=popover-content]:shadow-none in-data-[slot=popover-content]:ring-0",
        className,
      )}
      data-slot="command"
      {...props}
    />
  );
}

/**
 * A {@link Command} inside a dialog, e.g. a command palette. `title` and
 * `description` are read by screen readers only; `showCloseButton` defaults to
 * `false`.
 */
function CommandDialog({
  title,
  description,
  children,
  className,
  showCloseButton = false,
  ...props
}: React.ComponentProps<typeof Dialog> & {
  className?: string;
  description?: string;
  showCloseButton?: boolean;
  title?: string;
}) {
  const t = useTranslations("core.global.command_palette");

  return (
    <Dialog {...props}>
      <DialogContent
        className={cn(
          commandPosition,
          commandFrame,
          "translate-y-0 gap-0 overflow-hidden inset-ring-0 transition-none data-starting-style:scale-100 data-starting-style:opacity-100",
          showCloseButton && "[&_[data-slot=command-input-wrapper]]:pe-14",
          className,
        )}
        overlayClassName="transition-none data-starting-style:opacity-100"
        showCloseButton={showCloseButton}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{title ?? t("title")}</DialogTitle>
          <DialogDescription>{description ?? t("desc")}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** Filters the menu. In a popover the search bar becomes an inset field. */
function CommandInput({
  className,
  hint,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Input> & {
  /** Optional trailing hint, hidden in narrow menus and on touchscreens. */
  hint?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        commandBar,
        "focus-within:border-ring @container",
        "in-data-[slot=popover-content]:bg-card dark:in-data-[slot=popover-content]:bg-input/30 in-data-[slot=popover-content]:text-card-foreground in-data-[slot=popover-content]:m-2 in-data-[slot=popover-content]:h-9 in-data-[slot=popover-content]:gap-2 in-data-[slot=popover-content]:rounded-md in-data-[slot=popover-content]:border in-data-[slot=popover-content]:px-2 in-data-[slot=popover-content]:shadow-xs",
        "in-data-[slot=popover-content]:ease-fluid in-data-[slot=popover-content]:not-focus-within:border-input in-data-[slot=popover-content]:focus-within:outline-ring in-data-[slot=popover-content]:transition-[border-color,box-shadow] in-data-[slot=popover-content]:duration-150 in-data-[slot=popover-content]:focus-within:outline-1 motion-reduce:transition-none",
      )}
      data-slot="command-input-wrapper"
    >
      <MagnifyingGlassIcon
        aria-hidden
        className="text-muted-foreground pointer-events-none size-4.5 shrink-0 in-data-[slot=popover-content]:size-4"
        weight="duotone"
      />
      <CommandPrimitive.Input
        className={cn(
          "placeholder:text-muted-foreground h-full min-w-0 flex-1 bg-transparent text-base outline-none disabled:cursor-not-allowed in-data-[slot=popover-content]:pointer-fine:text-sm",
          className,
        )}
        data-slot="command-input"
        {...props}
      />
      {hint && (
        <span
          aria-hidden
          className="text-muted-foreground hidden shrink-0 items-center gap-1 text-xs font-medium @sm:pointer-fine:flex"
        >
          {hint}
        </span>
      )}
    </div>
  );
}

/** The scrolling list of groups and items. */
function CommandList({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      className={cn(
        commandResults,
        "in-data-[slot=popover-content]:max-h-72 [&>[cmdk-list-sizer]]:p-1.25",
        className,
      )}
      data-slot="command-list"
      {...props}
    />
  );
}

/** Shown when nothing matches the search. */
function CommandEmpty({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      className={cn(
        // cmdk registers items after hydration. Avoid showing an empty message
        // alongside server-rendered results before that first registration.
        "text-muted-foreground px-3 py-6 text-center text-sm leading-relaxed wrap-anywhere [[cmdk-list-sizer]:has([cmdk-item])_&]:hidden",
        className,
      )}
      data-slot="command-empty"
      {...props}
    />
  );
}

/** A titled group of items (`heading`). */
function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      className={cn(
        "**:[[cmdk-group-heading]]:text-muted-foreground **:[[cmdk-group-heading]]:px-2.5 **:[[cmdk-group-heading]]:pt-2.5 **:[[cmdk-group-heading]]:pb-1 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:font-medium",
        className,
      )}
      data-slot="command-group"
      {...props}
    />
  );
}

/** A divider between groups. */
function CommandSeparator({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Separator>) {
  return (
    <CommandPrimitive.Separator
      className={cn(menuSeparatorClassName, className)}
      data-slot="command-separator"
      {...props}
    />
  );
}

/**
 * One action; shows a check mark while `data-checked` is true, unless it has a
 * shortcut.
 */
function CommandItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      className={cn(
        // cmdk also renders data-disabled="false", so match only the true value.
        commandRow,
        "group/command-item relative outline-hidden data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 in-data-[slot=popover-content]:pointer-fine:min-h-8.5 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not(:first-child):not([class*='size-'])]:size-4",
        "[&>svg:first-child]:bg-popover [&>svg:first-child]:text-muted-foreground [&>svg:first-child]:ring-border [&>svg:first-child]:size-6 [&>svg:first-child]:rounded-sm [&>svg:first-child]:p-1 [&>svg:first-child]:ring-1",
        className,
      )}
      data-slot="command-item"
      {...props}
    >
      {children}
      <CheckIcon
        aria-hidden
        className="ms-auto hidden size-4 group-has-data-[slot=command-shortcut]/command-item:hidden! group-data-[checked=true]/command-item:block"
      />
    </CommandPrimitive.Item>
  );
}

/** A keyboard shortcut hint at the item's end. */
function CommandShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        menuShortcutClassName,
        "group-data-[selected=true]/command-item:text-foreground group-data-[selected=true]/command-item:**:data-[slot=kbd]:bg-popover inline-flex items-center gap-1",
        className,
      )}
      data-slot="command-shortcut"
      {...props}
    />
  );
}

export {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
};
