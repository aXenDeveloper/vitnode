import { NumberField as NumberFieldPrimitive } from "@base-ui/react/number-field";
import { MinusIcon, PlusIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { fieldGroupClassName } from "./field-styles";
import { TooltipWithContent } from "./tooltip";

type NumberFieldSize = "default" | "lg" | "sm";

const stepperButtonClassName = cn(
  "text-muted-foreground ease-fluid focus-visible:outline-ring relative order-last grid size-7 shrink-0 cursor-pointer touch-manipulation place-items-center rounded-sm transition-colors duration-150 select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:transition-none",
  "not-data-disabled:hover:bg-muted not-data-disabled:hover:text-foreground not-data-disabled:active:bg-accent not-data-disabled:active:text-accent-foreground data-disabled:cursor-default data-disabled:opacity-35 data-readonly:hidden",
  "group-data-[size=lg]/number-field:size-8 group-data-[size=sm]/number-field:size-6 pointer-coarse:min-w-11 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:top-1/2 pointer-coarse:after:h-11 pointer-coarse:after:-translate-y-1/2",
  "[&_svg]:ease-fluid motion-reduce:transition-none [&_svg]:pointer-events-none motion-safe:[&_svg]:transition-transform motion-safe:[&_svg]:duration-150 motion-safe:not-focus-visible:not-data-disabled:active:[&_svg]:scale-97 [&_svg:not([class*='size-'])]:size-4",
);

const affixClassName =
  "text-muted-foreground pointer-events-none max-w-2/5 truncate text-sm select-none";

/**
 * A locale-aware number input with trailing steppers. Hold either button to repeat.
 * `size`: `sm`, `default` (default) or `lg`, applied to every part inside.
 */
function NumberField({
  className,
  locale,
  onValueChange,
  size = "default",
  ...props
}: NumberFieldPrimitive.Root.Props & { size?: NumberFieldSize }) {
  const appLocale = useLocale();
  const stepAnimation = React.useRef<Animation | undefined>(undefined);

  return (
    <NumberFieldPrimitive.Root
      className={cn(
        "group/number-field flex w-full max-w-full min-w-0 flex-col items-start gap-2",
        className,
      )}
      data-size={size}
      data-slot="number-field"
      locale={locale ?? appLocale}
      onValueChange={(value, details) => {
        onValueChange?.(value, details);
        if (details.isCanceled) return;

        // Move the editable input itself so selection, focus and form refs survive a step.
        stepAnimation.current?.cancel();
        const { direction, event, reason } = details;
        if (
          !direction ||
          event.type.startsWith("key") ||
          (event instanceof MouseEvent &&
            event.type === "click" &&
            event.detail === 0) ||
          (reason !== "increment-press" && reason !== "decrement-press") ||
          !(event.target instanceof Element) ||
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
        )
          return;

        const input = event.target
          .closest('[data-slot="number-field-group"]')
          ?.querySelector<HTMLInputElement>('[data-slot="number-field-input"]');
        stepAnimation.current = input?.animate?.(
          [
            {
              opacity: 0.65,
              transform: `translateY(${direction * 3}px)`,
            },
            { opacity: 1, transform: "none" },
          ],
          { duration: 150, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        );
      }}
      {...props}
    />
  );
}

/** The bordered box holding the input and the stepper buttons. */
function NumberFieldGroup({
  className,
  onClick,
  ...props
}: NumberFieldPrimitive.Group.Props) {
  return (
    <NumberFieldPrimitive.Group
      className={cn(
        fieldGroupClassName,
        "data-readonly:bg-muted data-readonly:text-foreground flex h-10 w-full cursor-text items-center gap-0.5 ps-3 pe-1.5 group-data-[size=lg]/number-field:h-12 group-data-[size=sm]/number-field:h-8 group-data-[size=sm]/number-field:ps-2.5 group-data-[size=sm]/number-field:pe-1 data-disabled:cursor-not-allowed data-readonly:shadow-none",
        className,
      )}
      data-slot="number-field-group"
      onClick={event => {
        onClick?.(event);
        if (!event.defaultPrevented && event.target === event.currentTarget) {
          event.currentTarget.querySelector("input")?.focus();
        }
      }}
      {...props}
    />
  );
}

/** An editable value. Affixes stay outside the text selection and submitted value. */
function NumberFieldInput({
  "aria-describedby": describedBy,
  className,
  prefixLabel,
  unitLabel,
  ...props
}: {
  /** Short text before the number, such as a currency symbol. */
  prefixLabel?: string;
  /** Short unit after the number, such as “tokens”. */
  unitLabel?: string;
} & NumberFieldPrimitive.Input.Props) {
  const id = React.useId();
  const descriptions = [
    describedBy,
    prefixLabel && `${id}-prefix`,
    unitLabel && `${id}-unit`,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      {prefixLabel && (
        <span className={affixClassName} id={`${id}-prefix`}>
          {prefixLabel}
        </span>
      )}
      <NumberFieldPrimitive.Input
        aria-describedby={descriptions || undefined}
        className={cn(
          "placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground h-full min-w-0 bg-transparent text-start text-base text-ellipsis tabular-nums outline-none disabled:cursor-not-allowed pointer-fine:text-sm",
          unitLabel ? "field-sizing-content max-w-full min-w-[2ch]" : "flex-1",
          className,
        )}
        data-slot="number-field-input"
        {...props}
      />
      {unitLabel && (
        <span className={cn(affixClassName, "me-auto")} id={`${id}-unit`}>
          {unitLabel}
        </span>
      )}
    </>
  );
}

/**
 * The minus button, with a translated `aria-label`. Defaults to a minus icon.
 */
function NumberFieldDecrement({
  children,
  className,
  ...props
}: NumberFieldPrimitive.Decrement.Props) {
  const t = useTranslations("core.global");

  const label = props["aria-label"] ?? t("decrease");

  return (
    <TooltipWithContent text={label}>
      <NumberFieldPrimitive.Decrement
        aria-label={label}
        className={cn(stepperButtonClassName, className)}
        data-slot="number-field-decrement"
        {...props}
      >
        {children ?? <MinusIcon aria-hidden />}
      </NumberFieldPrimitive.Decrement>
    </TooltipWithContent>
  );
}

/** The plus button, with a translated `aria-label`. Defaults to a plus icon. */
function NumberFieldIncrement({
  children,
  className,
  ...props
}: NumberFieldPrimitive.Increment.Props) {
  const t = useTranslations("core.global");

  const label = props["aria-label"] ?? t("increase");

  return (
    <TooltipWithContent text={label}>
      <NumberFieldPrimitive.Increment
        aria-label={label}
        className={cn(stepperButtonClassName, className)}
        data-slot="number-field-increment"
        {...props}
      >
        {children ?? <PlusIcon aria-hidden />}
      </NumberFieldPrimitive.Increment>
    </TooltipWithContent>
  );
}

const ScrubCursorIcon = (props: React.ComponentProps<"svg">) => (
  <svg
    aria-hidden="true"
    fill="black"
    height="14"
    stroke="white"
    viewBox="0 0 26 14"
    width="26"
    xmlns="http://www.w3.org/2000/svg"
    {...props}
  >
    <path d="M19.5 5.5L6.49737 5.51844V2L1 6.9999L6.5 12L6.49737 8.5L19.5 8.5V12L25 6.9999L19.5 2V5.5Z" />
  </svg>
);

/** Drag this label sideways to step the field. Set `htmlFor` to the root's `id`. */
function NumberFieldScrubArea({
  className,
  htmlFor,
  label,
  ...props
}: NumberFieldPrimitive.ScrubArea.Props & {
  htmlFor: string;
  label: React.ReactNode;
}) {
  return (
    <NumberFieldPrimitive.ScrubArea
      className={cn(
        "flex cursor-ew-resize touch-none select-none group-data-disabled/number-field:pointer-events-none group-data-disabled/number-field:opacity-50 group-data-readonly/number-field:cursor-default",
        className,
      )}
      data-slot="number-field-scrub-area"
      {...props}
    >
      <label
        className="cursor-inherit text-sm leading-none font-medium"
        htmlFor={htmlFor}
      >
        {label}
      </label>
      <NumberFieldPrimitive.ScrubAreaCursor
        className="drop-shadow-sm"
        data-slot="number-field-scrub-area-cursor"
      >
        <ScrubCursorIcon />
      </NumberFieldPrimitive.ScrubAreaCursor>
    </NumberFieldPrimitive.ScrubArea>
  );
}

export {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
  NumberFieldScrubArea,
};
