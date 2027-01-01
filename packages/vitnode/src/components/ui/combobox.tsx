import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import {
  ArrowDownIcon,
  ArrowElbowDownLeftIcon,
  ArrowUpIcon,
  CaretDownIcon,
  CheckIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence, MotionConfig, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { PopupExit } from "@/components/ui/popup-exit";

import { fieldGroupClassName } from "./field-styles";
import { glideHighlightFrom } from "./glide-highlight";
import { Kbd, KbdGroup } from "./kbd";
import {
  menuLabelClassName,
  menuRowClassName,
  menuSeparatorClassName,
  popupMotionClassName,
  popupSurfaceClassName,
} from "./menu-styles";
import { SlidingNumber } from "./sliding-number";
import { TooltipWithContent } from "./tooltip";

const MultipleContext = React.createContext(false);
const HighlightContext =
  React.createContext<null | React.RefCallback<HTMLSpanElement>>(null);
const QueryContext = React.createContext("");

/** Search a list of options. Use `multiple` to keep the list open between picks. */
const Combobox = <
  Value,
  Multiple extends boolean | undefined = false,
  Item = Value,
>({
  onItemHighlighted,
  onInputValueChange,
  ...props
}: ComboboxPrimitive.Root.Props<Value, Multiple, Item>) => {
  const pointer = React.useRef(false);
  const previous = React.useRef<HTMLSpanElement | null>(null);
  const highlight = React.useCallback((next: HTMLSpanElement | null) => {
    if (!next) return;
    const last = previous.current;
    previous.current = next;
    if (last === next) return;

    // Read the moving background before cancelling it so fast reversals
    // continue from its current position. Keyboard and filtering snap.
    const glide =
      pointer.current &&
      last?.isConnected &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // A picked row that leaves the list hands its highlight to the next one.
    // The glide matches the fold, so the highlight holds still meanwhile.
    const leaving = last?.isConnected
      ? null
      : next.closest("[data-slot=combobox-item]")?.previousElementSibling;
    const from = glide
      ? last.getBoundingClientRect()
      : leaving?.matches("[data-slot=combobox-leaving-item]")
        ? leaving.getBoundingClientRect()
        : null;
    for (const animation of last?.getAnimations() ?? []) animation.cancel();
    if (from?.height) glideHighlightFrom(next, from);
  }, []);
  const [search, setSearch] = React.useState("");

  return (
    <MultipleContext value={!!props.multiple}>
      <HighlightContext value={highlight}>
        <QueryContext
          value={
            typeof props.inputValue === "string" ? props.inputValue : search
          }
        >
          <ComboboxPrimitive.Root<Value, Multiple, Item>
            {...props}
            onInputValueChange={(value, details) => {
              onInputValueChange?.(value, details);
              if (!details.isCanceled && props.inputValue === undefined) {
                setSearch(details.reason === "input-change" ? value : "");
              }
            }}
            onItemHighlighted={(item, details) => {
              pointer.current = details.reason === "pointer";
              // Moving onto a nested label can briefly clear the active item.
              if (!pointer.current && details.index < 0)
                previous.current = null;
              onItemHighlighted?.(item, details);
            }}
          />
        </QueryContext>
      </HighlightContext>
    </MultipleContext>
  );
};

/** Emphasizes the typed part of a custom option label. */
const ComboboxMatch = ({ children }: { children: string }) => {
  const query = React.use(QueryContext).trim();
  const start = query
    ? children.toLowerCase().indexOf(query.toLowerCase())
    : -1;
  if (start < 0) return children;

  return (
    <>
      {children.slice(0, start)}
      <mark className="bg-primary/15 rounded-sm text-inherit">
        {children.slice(start, start + query.length)}
      </mark>
      {children.slice(start + query.length)}
    </>
  );
};

/** Renders the selected value or passes it to a render function. */
function ComboboxValue({ ...props }: ComboboxPrimitive.Value.Props) {
  return <ComboboxPrimitive.Value data-slot="combobox-value" {...props} />;
}

/** Opens or closes the list and rotates its caret with the popup. */
function ComboboxTrigger({
  className,
  children,
  ...props
}: ComboboxPrimitive.Trigger.Props) {
  return (
    <ComboboxPrimitive.Trigger
      className={cn(
        "group/combobox-trigger [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      data-slot="combobox-trigger"
      {...props}
    >
      {children}
      <CaretDownIcon
        aria-hidden
        className="text-muted-foreground ease-fluid pointer-events-none size-3.5 transition-transform duration-150 group-data-popup-open/combobox-trigger:rotate-180 motion-reduce:transition-none"
      />
    </ComboboxPrimitive.Trigger>
  );
}

const ComboboxToggle = ({ disabled }: { disabled?: boolean }) => {
  const t = useTranslations("core.global");
  const multiple = React.use(MultipleContext);
  const label = t(multiple ? "select_options" : "select_option");

  return (
    <TooltipWithContent text={label}>
      <ComboboxTrigger
        aria-label={label}
        className="text-muted-foreground hover:text-foreground size-7 group-has-data-combobox-clear/input-group:hidden"
        disabled={disabled}
        render={<Button aria-label={label} size="icon-xs" variant="ghost" />}
      />
    </TooltipWithContent>
  );
};

/**
 * The combobox's text input inside an input group. `showTrigger` (default
 * `true`) adds a button that opens the list; `showClear` (default `false`) adds
 * a clear button, which takes the trigger's place while there is a value.
 */
function ComboboxInput({
  className,
  children,
  disabled = false,
  showTrigger = true,
  showClear = false,
  ...props
}: ComboboxPrimitive.Input.Props & {
  showClear?: boolean;
  showTrigger?: boolean;
}) {
  const t = useTranslations("core.global");

  return (
    <ComboboxPrimitive.InputGroup
      render={<InputGroup className={cn("w-full", className)} />}
    >
      <ComboboxPrimitive.Input
        disabled={disabled}
        render={<InputGroupInput />}
        {...props}
      />
      {(showTrigger || showClear) && (
        <InputGroupAddon align="inline-end">
          {showTrigger && <ComboboxToggle disabled={disabled} />}
          {showClear && (
            <TooltipWithContent text={t("clear")}>
              <ComboboxPrimitive.Clear
                aria-label={t("clear")}
                className="ease-fluid size-7 transition-[opacity,scale] duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-safe:data-ending-style:scale-97 motion-safe:data-starting-style:scale-97"
                data-combobox-clear=""
                data-slot="combobox-clear"
                disabled={disabled}
                render={<InputGroupButton size="icon-xs" variant="ghost" />}
              >
                <XIcon aria-hidden className="pointer-events-none" />
              </ComboboxPrimitive.Clear>
            </TooltipWithContent>
          )}
        </InputGroupAddon>
      )}
      {children}
    </ComboboxPrimitive.InputGroup>
  );
}

const ComboboxFooter = () => {
  const t = useTranslations("core.global");

  return (
    <div
      className="text-muted-foreground @container flex min-h-8 shrink-0 items-center justify-between px-2.5 text-xs"
      data-slot="combobox-footer"
    >
      <span aria-atomic="true" aria-live="polite">
        <ComboboxValue>
          {(values: unknown[]): React.ReactNode =>
            t.rich("selected_count", {
              count: values.length,
              number: () => <SlidingNumber value={values.length} />,
            })
          }
        </ComboboxValue>
      </span>
      <span
        aria-hidden
        className="hidden items-center gap-1.5 whitespace-nowrap @min-[21rem]:pointer-fine:flex"
      >
        <KbdGroup>
          <Kbd className="bg-popover text-popover-foreground px-0">
            <ArrowUpIcon aria-hidden />
          </Kbd>
          <Kbd className="bg-popover text-popover-foreground px-0">
            <ArrowDownIcon aria-hidden />
          </Kbd>
        </KbdGroup>
        {t("combobox.move")}
        <Kbd className="bg-popover text-popover-foreground px-0">
          <ArrowElbowDownLeftIcon aria-hidden />
        </Kbd>
        {t("combobox.toggle")}
      </span>
    </div>
  );
};

/**
 * The popup holding the option list, rendered in a portal; opens below and
 * aligned to the start of the input by default.
 */
function ComboboxContent({
  className,
  children,
  side = "bottom",
  sideOffset = 6,
  align = "start",
  alignOffset = 0,
  anchor,
  ...props
}: ComboboxPrimitive.Popup.Props &
  Pick<
    ComboboxPrimitive.Positioner.Props,
    "align" | "alignOffset" | "anchor" | "side" | "sideOffset"
  >) {
  const multiple = React.use(MultipleContext);

  return (
    <ComboboxPrimitive.Portal>
      <PopupExit />
      <ComboboxPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        className="isolate z-50"
        side={side}
        sideOffset={sideOffset}
      >
        <ComboboxPrimitive.Popup
          className={cn(
            popupSurfaceClassName,
            popupMotionClassName,
            "group/combobox-content relative flex max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) flex-col overflow-hidden rounded-lg outline-none",
            multiple && "bg-muted text-foreground rounded-xl p-1 pb-0",
            className,
          )}
          data-chips={multiple}
          data-slot="combobox-content"
          {...props}
        >
          <div
            className={cn(
              "flex min-h-0 flex-col overflow-hidden *:data-[slot=input-group]:m-1 *:data-[slot=input-group]:mb-0 *:data-[slot=input-group]:h-8 *:data-[slot=input-group]:w-auto *:data-[slot=input-group]:shadow-none",
              multiple &&
                "bg-popover text-popover-foreground ring-border rounded-lg shadow-xs ring-1",
            )}
          >
            {children}
          </div>
          {multiple && <ComboboxFooter />}
        </ComboboxPrimitive.Popup>
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  );
}

/** The scrolling list of options. */
function ComboboxList({ className, ...props }: ComboboxPrimitive.List.Props) {
  return (
    <ComboboxPrimitive.List
      className={cn(
        "no-scrollbar isolate max-h-69 min-h-0 scroll-py-1.25 overflow-y-auto overscroll-contain p-1.25 [overflow-anchor:none] data-empty:p-0",
        className,
      )}
      data-slot="combobox-list"
      {...props}
    />
  );
}

const optionRowClassName = "min-h-9 w-full gap-2.5 pe-8";

const FLUID = [0.22, 1, 0.36, 1] as const;
const HIGHLIGHT_TRANSITION = { duration: 0.22, ease: FLUID } as const;

/**
 * One option, with a check mark while selected. The highlight glides between
 * options for the pointer and moves instantly for arrow keys.
 */
function ComboboxItem({
  className,
  children,
  entering,
  onEntered,
  ...props
}: ComboboxPrimitive.Item.Props & {
  /**
   * Set it on a one-line option that joins the open list: it unfolds, so the
   * options below slide down to make room. Clear it in `onEntered`. With
   * reduced motion the option only fades in and `onEntered` isn't called.
   */
  entering?: boolean;
  onEntered?: () => void;
}) {
  const highlight = React.use(HighlightContext);
  return (
    <ComboboxPrimitive.Item
      className={cn(
        menuRowClassName,
        optionRowClassName,
        "group/option data-highlighted:bg-transparent",
        // The clip grows with the space, so the rows moving down never pass
        // over visible text.
        entering &&
          "ease-fluid transition-[margin-bottom,clip-path,opacity] duration-220 [clip-path:inset(0)] motion-reduce:transition-opacity starting:-mb-9 starting:opacity-0 starting:[clip-path:inset(0_0_100%)] pointer-coarse:starting:-mb-11",
        className,
      )}
      data-slot="combobox-item"
      onTransitionEnd={
        entering
          ? event => {
              if (
                event.target === event.currentTarget &&
                event.propertyName === "margin-bottom"
              ) {
                onEntered?.();
              }
            }
          : undefined
      }
      render={(itemProps, state) => (
        <div {...itemProps}>
          <span
            aria-hidden
            className="bg-accent pointer-events-none invisible absolute inset-0 -z-10 origin-top rounded-[inherit] group-data-highlighted/option:visible"
            data-slot="combobox-item-highlight"
            ref={state.highlighted ? highlight : null}
          />
          {itemProps.children}
        </div>
      )}
      {...props}
    >
      {typeof children === "string" ? (
        <span className="min-w-0">
          <ComboboxMatch>{children}</ComboboxMatch>
        </span>
      ) : (
        children
      )}
      <span
        aria-hidden
        className="ease-fluid pointer-events-none absolute end-2.5 flex size-4 items-center justify-center opacity-0 transition-[opacity,scale] duration-150 group-aria-selected/option:opacity-100 motion-safe:scale-95 motion-safe:group-aria-selected/option:scale-100"
      >
        <CheckIcon aria-hidden className="pointer-events-none" />
      </span>
    </ComboboxPrimitive.Item>
  );
}

/**
 * A row that has just left the list. Render it in the option's old place: it
 * fades and folds away, so the options below slide into the gap. It can't be
 * highlighted or picked. Unmount it in `onLeft`. With reduced motion the row
 * disappears at once and `onLeft` isn't called.
 */
function ComboboxLeavingItem({
  children,
  onLeft,
}: {
  children: React.ReactNode;
  onLeft: () => void;
}) {
  return (
    <div
      aria-hidden
      className="ease-fluid pointer-events-none grid grid-rows-[0fr] opacity-0 transition-[grid-template-rows,opacity] duration-180 motion-reduce:hidden starting:grid-rows-[1fr] starting:opacity-100"
      data-slot="combobox-leaving-item"
      onTransitionEnd={event => {
        if (
          event.target === event.currentTarget &&
          event.propertyName === "grid-template-rows"
        ) {
          onLeft();
        }
      }}
    >
      <div className="min-h-0 overflow-hidden">
        <div className={cn(menuRowClassName, optionRowClassName)}>
          {children}
        </div>
      </div>
    </div>
  );
}

/** Groups related options under a shared label. */
function ComboboxGroup({ ...props }: ComboboxPrimitive.Group.Props) {
  return <ComboboxPrimitive.Group data-slot="combobox-group" {...props} />;
}

/** Visible heading for an option group. */
function ComboboxLabel({
  className,
  ...props
}: ComboboxPrimitive.GroupLabel.Props) {
  return (
    <ComboboxPrimitive.GroupLabel
      className={cn(menuLabelClassName, className)}
      data-slot="combobox-label"
      {...props}
    />
  );
}

/** Renders the filtered options of the current group. */
function ComboboxCollection({ ...props }: ComboboxPrimitive.Collection.Props) {
  return (
    <ComboboxPrimitive.Collection data-slot="combobox-collection" {...props} />
  );
}

/** Shown when no option matches the input. */
function ComboboxEmpty({ className, ...props }: ComboboxPrimitive.Empty.Props) {
  return (
    <ComboboxPrimitive.Empty
      className={cn(
        "text-muted-foreground hidden w-full justify-center px-3 py-5 text-center text-sm group-data-empty/combobox-content:flex",
        className,
      )}
      data-slot="combobox-empty"
      {...props}
    />
  );
}

/** Divides adjacent sections in the option list. */
function ComboboxSeparator({
  className,
  ...props
}: ComboboxPrimitive.Separator.Props) {
  return (
    <ComboboxPrimitive.Separator
      className={cn(menuSeparatorClassName, className)}
      data-slot="combobox-separator"
      {...props}
    />
  );
}

/**
 * The field holding the selected chips and the search input of a `multiple`
 * combobox. Pass it to `ComboboxContent` as the `anchor` so the list matches
 * its width. `showTrigger` (default `true`) adds a chevron that opens the list.
 */
function ComboboxChips({
  className,
  children,
  showTrigger = true,
  ...props
}: ComboboxPrimitive.Chips.Props &
  React.ComponentPropsWithRef<typeof ComboboxPrimitive.Chips> & {
    showTrigger?: boolean;
  }) {
  return (
    <ComboboxPrimitive.Chips
      className={cn(
        fieldGroupClassName,
        "relative flex min-h-10 w-full items-start gap-1 bg-clip-padding p-1.25 text-sm",
        className,
      )}
      data-slot="combobox-chips"
      {...props}
    >
      <MotionFeatures withLayoutAndDrag>
        <MotionConfig reducedMotion="user">
          <div className="relative flex min-w-0 flex-1 flex-wrap items-center gap-1">
            {children}
          </div>
        </MotionConfig>
      </MotionFeatures>
      {showTrigger && <ComboboxToggle />}
    </ComboboxPrimitive.Chips>
  );
}

const CHIP_TRANSITION = {
  scale: { duration: 0.18, ease: FLUID },
  layout: { duration: 0.2, ease: "easeInOut" },
  opacity: { duration: 0.16, ease: FLUID },
} as const;
const CHIP_INITIAL = { opacity: 0, scale: 0.95 };
const CHIP_VISIBLE = { opacity: 1, scale: 1 };
const CHIP_EXIT = {
  opacity: 0,
  scale: 0.97,
  transition: { duration: 0.13, ease: FLUID },
} as const;

const chipClassName =
  "bg-muted text-foreground inset-ring-border focus-visible:outline-ring flex h-7 w-fit max-w-full min-w-0 items-center justify-center gap-1.5 rounded-sm px-2 text-sm whitespace-nowrap inset-ring focus-visible:outline-2 focus-visible:-outline-offset-1 has-data-[slot=avatar]:ps-1 has-disabled:pointer-events-none has-disabled:cursor-not-allowed has-disabled:opacity-50 has-[button]:pe-0.5";

const chipRemoveClassName =
  "[&_svg_path[opacity]]:hidden text-muted-foreground hover:bg-foreground/10 hover:text-foreground size-5 rounded-sm focus-visible:-outline-offset-2";

/** Keeps exiting chips visible while the remaining values move into place. */
function ComboboxChipList({ children }: { children: React.ReactNode }) {
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {children}
    </AnimatePresence>
  );
}

const ComboboxChipMotion = ({
  children,
  ref,
}: {
  children: React.ReactNode;
  ref?: React.Ref<HTMLDivElement>;
}) => (
  <m.div
    animate={CHIP_VISIBLE}
    className="flex max-w-full min-w-0"
    data-slot="combobox-chip-motion"
    exit={CHIP_EXIT}
    initial={CHIP_INITIAL}
    layout="position"
    ref={ref}
    transition={CHIP_TRANSITION}
  >
    {children}
  </m.div>
);

/**
 * One selected value inside `ComboboxChips`, wrapped in `ComboboxChipList` so
 * it scales in and out. `showRemove` (default `true`) adds a remove
 * button, labelled with the chip's text when `children` is a string. `icon`
 * goes before the text and keeps that label.
 */
function ComboboxChip({
  className,
  children,
  icon,
  label: accessibleLabel,
  ref,
  showRemove = true,
  ...props
}: Omit<ComboboxPrimitive.Chip.Props, "ref"> & {
  icon?: React.ReactNode;
  /** Names the remove button when the chip contains custom markup. */
  label?: string;
  ref?: React.Ref<HTMLDivElement>;
  showRemove?: boolean;
}) {
  const t = useTranslations("core.global");
  const isPresent = useIsPresent();
  const name =
    accessibleLabel ?? (typeof children === "string" ? children : undefined);
  const removeLabel = name ? t("remove_named", { name }) : t("remove");
  const label = (
    <>
      {icon}
      <span className="min-w-0 truncate">{children}</span>
    </>
  );

  return (
    <ComboboxChipMotion ref={ref}>
      {isPresent ? (
        <ComboboxPrimitive.Chip
          className={cn(chipClassName, className)}
          data-slot="combobox-chip"
          {...props}
        >
          {label}
          {showRemove && (
            <TooltipWithContent text={removeLabel}>
              <ComboboxPrimitive.ChipRemove
                className={chipRemoveClassName}
                data-slot="combobox-chip-remove"
                render={
                  <Button
                    aria-label={removeLabel}
                    size="icon-xs"
                    variant="ghost"
                  />
                }
              >
                <XIcon aria-hidden className="pointer-events-none" />
              </ComboboxPrimitive.ChipRemove>
            </TooltipWithContent>
          )}
        </ComboboxPrimitive.Chip>
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            chipClassName,
            "pointer-events-none",
            showRemove && "pe-0.5",
            className,
          )}
        >
          {label}
          {showRemove && (
            <span
              className={cn(
                chipRemoveClassName,
                "flex items-center justify-center",
              )}
              data-slot="combobox-chip-remove"
            >
              <XIcon aria-hidden className="size-3" />
            </span>
          )}
        </span>
      )}
    </ComboboxChipMotion>
  );
}

/** Displays the number of selected values omitted by a chip limit. */
function ComboboxChipOverflow({
  count,
  ref,
}: {
  count: number;
  ref?: React.Ref<HTMLDivElement>;
}) {
  const t = useTranslations("core.global");

  return (
    <ComboboxChipMotion ref={ref}>
      <span
        className={cn(chipClassName, "text-muted-foreground tabular-nums")}
        data-slot="combobox-chip-overflow"
      >
        <span className="sr-only">{t("more_count", { count })}</span>
        <span aria-hidden>
          +<SlidingNumber value={count} />
        </span>
      </span>
    </ComboboxChipMotion>
  );
}

/**
 * Search input that moves with the selected chips. Leave `placeholder` out
 * while there are chips: it returns once the last one has faded out.
 */
function ComboboxChipsInput({
  className,
  placeholder,
  ...props
}: ComboboxPrimitive.Input.Props) {
  return (
    <ComboboxPrimitive.Input
      className={cn(
        "placeholder:text-muted-foreground h-7 min-w-16 flex-1 bg-transparent px-1.5 text-base outline-none pointer-fine:text-sm",
        // The delay is the chip's exit, which it would otherwise show through.
        placeholder
          ? "placeholder:transition-opacity placeholder:delay-130 placeholder:duration-150"
          : "placeholder:opacity-0",
        className,
      )}
      data-slot="combobox-chip-input"
      // A blank one keeps `::placeholder` in place, so it has a state to fade from.
      placeholder={placeholder ?? " "}
      render={<m.input layout="position" transition={HIGHLIGHT_TRANSITION} />}
      {...props}
    />
  );
}

/** Share this ref between the chips field and the popup positioner. */
function useComboboxAnchor() {
  return React.useRef<HTMLDivElement | null>(null);
}

export {
  Combobox,
  ComboboxChip,
  ComboboxChipList,
  ComboboxChipOverflow,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxLeavingItem,
  ComboboxList,
  ComboboxMatch,
  ComboboxSeparator,
  ComboboxTrigger,
  ComboboxValue,
  useComboboxAnchor,
};
