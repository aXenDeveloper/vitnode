import { Select as SelectPrimitive } from "@base-ui/react/select";
import { CaretDownIcon, CaretUpIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import { PopupExit } from "@/components/ui/popup-exit";
import { ValueSwap, valueSwapKey } from "@/components/ui/value-swap";

import { fieldControlClassName } from "./field-styles";
import { glideHighlightFrom } from "./glide-highlight";
import {
  menuLabelClassName,
  menuPopupClassName,
  menuRowClassName,
  menuSeparatorClassName,
} from "./menu-styles";

/** A dropdown to pick one option (Base UI `Select`). */
function Select({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Root>) {
  return <SelectPrimitive.Root data-slot="select" {...props} />;
}

function SelectGroup({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return (
    <SelectPrimitive.Group
      className={cn("scroll-my-1", className)}
      data-slot="select-group"
      {...props}
    />
  );
}

/** Shows the selected option inside the trigger. */
function SelectValue({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Value>) {
  return (
    <SelectPrimitive.Value
      data-slot="select-value"
      render={(valueProps, state) => {
        const { children, ...rest } = valueProps;

        return (
          <span
            title={typeof children === "string" ? children : undefined}
            {...rest}
          >
            {/* `grow`: in a trigger wider than its value the box keeps its width,
                so a longer value isn't cut to the previous one's width. */}
            <ValueSwap
              className="grow truncate"
              swapKey={
                state.placeholder ? "placeholder" : valueSwapKey(state.value)
              }
            >
              {children}
            </ValueSwap>
          </span>
        );
      }}
      {...props}
    />
  );
}

/** The button that opens the {@link Select}. `size`: `default` or `sm`. */
function SelectTrigger({
  className,
  size = "default",
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger> & {
  size?: "default" | "sm";
}) {
  return (
    <SelectPrimitive.Trigger
      className={cn(
        fieldControlClassName,
        "group/select-trigger data-placeholder:text-muted-foreground data-popup-open:border-input relative flex w-fit max-w-full cursor-pointer items-center justify-between gap-2 ps-3 pe-2.5 text-start text-sm whitespace-nowrap select-none data-[size=default]:h-10 data-[size=sm]:h-8 data-[size=sm]:ps-2.5 data-[size=sm]:pe-2 *:data-[slot=select-value]:flex *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:grow *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 *:data-[slot=select-value]:truncate pointer-coarse:text-base pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-0.75 pointer-coarse:data-[size=sm]:after:-inset-y-1.75 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      data-size={size}
      data-slot="select-trigger"
      {...props}
    >
      {children}
      <CaretDownIcon
        aria-hidden
        className="text-muted-foreground ease-fluid pointer-events-none size-3.5 motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-data-popup-open/select-trigger:rotate-180"
      />
    </SelectPrimitive.Trigger>
  );
}

// Base UI focuses the highlighted row. Start from the previous highlight's
// live position, including when a pointer crosses several rows in one motion.
const glideHighlight = (event: React.FocusEvent<HTMLDivElement>) => {
  const { currentTarget, relatedTarget, target } = event;
  if (
    !(relatedTarget instanceof HTMLElement) ||
    !currentTarget.contains(relatedTarget) ||
    relatedTarget === currentTarget
  ) {
    return;
  }

  const selector = '[data-slot="select-highlight"]';
  const next = target.querySelector(selector);
  if (!next) return;
  for (const animation of next.getAnimations()) animation.cancel();
  if (
    target.matches(":focus-visible") ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }

  const previous = relatedTarget.querySelector(selector);
  if (!previous) return;
  glideHighlightFrom(next, previous.getBoundingClientRect());
};

/**
 * The options popup, portaled. Defaults: below the trigger, start-aligned,
 * 4px away, not aligned over the selected item (`alignItemWithTrigger: false`).
 */
function SelectContent({
  className,
  children,
  side = "bottom",
  sideOffset = 4,
  align = "start",
  alignOffset = 0,
  alignItemWithTrigger = false,
  anchor,
  onFocusCapture,
  ...props
}: Pick<
  React.ComponentProps<typeof SelectPrimitive.Positioner>,
  | "align"
  | "alignItemWithTrigger"
  | "alignOffset"
  | "anchor"
  | "side"
  | "sideOffset"
> &
  React.ComponentProps<typeof SelectPrimitive.Popup>) {
  return (
    <SelectPrimitive.Portal>
      <PopupExit />
      <SelectPrimitive.Positioner
        align={align}
        alignItemWithTrigger={alignItemWithTrigger}
        alignOffset={alignOffset}
        anchor={anchor}
        className="isolate z-50"
        side={side}
        sideOffset={sideOffset}
      >
        <SelectScrollUpButton />
        <SelectPrimitive.Popup
          className={cn(
            menuPopupClassName,
            "relative isolate max-h-[min(var(--available-height),--spacing(68))] w-(--anchor-width) min-w-[min(var(--available-width),--spacing(36))]",
            className,
          )}
          data-slot="select-content"
          onFocusCapture={event => {
            glideHighlight(event);
            onFocusCapture?.(event);
          }}
          {...props}
        >
          {children}
        </SelectPrimitive.Popup>
        <SelectScrollDownButton />
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  );
}

function SelectLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.GroupLabel>) {
  return (
    <SelectPrimitive.GroupLabel
      className={cn(menuLabelClassName, className)}
      data-slot="select-label"
      {...props}
    />
  );
}

/** One option. Only the main label participates in keyboard typeahead. */
const SelectItem = ({
  className,
  children,
  description,
  icon,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item> & {
  /** Secondary line shown only in the open list. */
  description?: React.ReactNode;
  /** Decorative icon before the label. */
  icon?: React.ReactNode;
}) => (
  <SelectPrimitive.Item
    className={cn(
      menuRowClassName,
      "group/select-item w-full py-1.75 data-highlighted:bg-transparent pointer-coarse:text-base",
      className,
    )}
    data-slot="select-item"
    {...props}
  >
    <span
      aria-hidden
      className="bg-accent pointer-events-none invisible absolute inset-0 -z-10 origin-top rounded-[inherit] group-data-highlighted/select-item:visible"
      data-slot="select-highlight"
    />
    {icon && (
      <span aria-hidden className="text-muted-foreground shrink-0">
        {icon}
      </span>
    )}
    <div className="grid min-w-0 flex-1">
      <SelectPrimitive.ItemText
        className={cn(
          "min-w-0 group-data-selected/select-item:font-medium",
          typeof children === "string" ? "truncate" : "flex items-center gap-2",
        )}
        title={typeof children === "string" ? children : undefined}
      >
        {children}
      </SelectPrimitive.ItemText>
      {description && (
        <span className="text-muted-foreground text-xs leading-relaxed">
          {description}
        </span>
      )}
    </div>
    <span className="pointer-events-none grid size-4 shrink-0 place-items-center">
      <SelectPrimitive.ItemIndicator>
        <svg
          aria-hidden
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2.5}
          viewBox="0 0 24 24"
        >
          <path
            className="ease-fluid motion-safe:transition-[stroke-dashoffset] motion-safe:duration-180 motion-safe:starting:[stroke-dashoffset:1]"
            d="M4 12l5 5 11-11"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={0}
          />
        </svg>
      </SelectPrimitive.ItemIndicator>
    </span>
  </SelectPrimitive.Item>
);

function SelectSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      className={cn(menuSeparatorClassName, "pointer-events-none", className)}
      data-slot="select-separator"
      {...props}
    />
  );
}

function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollUpArrow>) {
  return (
    <SelectPrimitive.ScrollUpArrow
      className={cn(
        "bg-popover inset-x-0 top-0 z-10 flex cursor-default items-center justify-center rounded-t-lg py-1 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      data-slot="select-scroll-up-button"
      {...props}
    >
      <CaretUpIcon aria-hidden />
    </SelectPrimitive.ScrollUpArrow>
  );
}

function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollDownArrow>) {
  return (
    <SelectPrimitive.ScrollDownArrow
      className={cn(
        "bg-popover inset-x-0 bottom-0 z-10 flex cursor-default items-center justify-center rounded-b-lg py-1 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      data-slot="select-scroll-down-button"
      {...props}
    >
      <CaretDownIcon aria-hidden />
    </SelectPrimitive.ScrollDownArrow>
  );
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
};
