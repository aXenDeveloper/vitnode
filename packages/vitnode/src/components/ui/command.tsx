import { CheckIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import { Command as CommandPrimitive } from "cmdk";
import { cn } from "cn";
import React from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon } from "@/components/ui/input-group";

/** A `cmdk` command menu: a filterable list of actions. */
function Command({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      className={cn(
        "bg-popover text-popover-foreground flex size-full flex-col overflow-hidden rounded-xl p-1 in-data-[slot=dialog-content]:bg-transparent in-data-[slot=popover-content]:bg-transparent",
        className,
      )}
      data-slot="command"
      {...props}
    />
  );
}

/**
 * A {@link Command} inside a dialog, e.g. a command palette. `title` and
 * `description` are read by screen readers only and default to English text, so
 * pass translated ones; `showCloseButton` defaults to `false`.
 */
function CommandDialog({
  title = "Command Palette",
  description = "Search for a command to run...",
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
  return (
    <Dialog {...props}>
      <DialogContent
        className={cn(
          "bg-popover/90 top-1/3 max-h-[calc(66.667dvh-2rem)] translate-y-0 grid-rows-[minmax(0,1fr)] overflow-hidden rounded-xl p-0 backdrop-blur-sm sm:max-h-[calc(66.667dvh-5rem)]",
          className,
        )}
        showCloseButton={showCloseButton}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** The search input that filters the menu, with a search icon. */
function CommandInput({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <div className="p-1 pb-0" data-slot="command-input-wrapper">
      <InputGroup className="border-input/30 bg-input/30 h-8 rounded-lg shadow-none">
        <CommandPrimitive.Input
          className={cn(
            "w-full text-base outline-hidden disabled:cursor-not-allowed disabled:opacity-50 pointer-fine:text-sm",
            className,
          )}
          data-slot="command-input"
          {...props}
        />
        <InputGroupAddon>
          <MagnifyingGlassIcon
            aria-hidden
            className="size-4 shrink-0 opacity-50"
            weight="duotone"
          />
        </InputGroupAddon>
      </InputGroup>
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
        "no-scrollbar max-h-72 min-h-0 scroll-py-1 overflow-x-hidden overflow-y-auto overscroll-contain outline-none in-data-[slot=dialog-content]:pb-2",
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
      className={cn("py-6 text-center text-sm", className)}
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
        "text-foreground **:[[cmdk-group-heading]]:text-muted-foreground overflow-hidden p-1 **:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:font-medium",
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
      className={cn("bg-foreground/10 -mx-1 h-px w-auto", className)}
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
        "group/command-item data-selected:bg-foreground/5 data-selected:text-foreground data-selected:**:[svg]:text-foreground relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none in-data-[slot=dialog-content]:rounded-md data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 pointer-coarse:py-2.5 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      data-slot="command-item"
      {...props}
    >
      {children}
      <CheckIcon
        aria-hidden
        className="ms-auto opacity-0 group-has-data-[slot=command-shortcut]/command-item:hidden group-data-[checked=true]/command-item:opacity-100"
        weight="duotone"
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
        "text-muted-foreground group-data-selected/command-item:text-foreground ms-auto text-xs tracking-widest",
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
