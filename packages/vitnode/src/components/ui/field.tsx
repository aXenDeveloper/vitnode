import { WarningCircleIcon } from "@phosphor-icons/react/ssr";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { AnimatePresence, useIsPresent } from "motion/react";
import * as m from "motion/react-m";

import { MotionFeatures } from "@/components/motion-features";
import { GlidingStepText } from "@/components/step-transition";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

/** A `fieldset` grouping related fields. */
function FieldSet({ className, ...props }: React.ComponentProps<"fieldset">) {
  return (
    <fieldset
      className={cn(
        "flex min-w-0 flex-col gap-4 has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3",
        className,
      )}
      data-slot="field-set"
      {...props}
    />
  );
}

/**
 * The fieldset's caption. `variant` is `"legend"` (default) or `"label"`, which
 * styles it like a field label.
 */
function FieldLegend({
  className,
  variant = "legend",
  ...props
}: React.ComponentProps<"legend"> & { variant?: "label" | "legend" }) {
  return (
    <legend
      className={cn(
        "mb-3 text-balance data-[variant=label]:text-sm data-[variant=label]:font-medium data-[variant=legend]:text-base data-[variant=legend]:font-semibold",
        className,
      )}
      data-slot="field-legend"
      data-variant={variant}
      {...props}
    />
  );
}

/** Stacks fields with consistent spacing. */
function FieldGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "group/field-group @container/field-group flex w-full min-w-0 flex-col gap-4 data-[slot=checkbox-group]:gap-3 *:data-[slot=field-group]:gap-4",
        className,
      )}
      data-slot="field-group"
      {...props}
    />
  );
}

// A stacked field fills the column without stretching a switch or checkbox.
const stackedField =
  "flex-col [&>:where(:not(.sr-only,[role=checkbox],[role=radio],[role=switch]))]:w-full";

const fieldVariants = cva("group/field flex w-full min-w-0 gap-2", {
  variants: {
    orientation: {
      vertical: stackedField,
      horizontal:
        "flex-row items-center gap-3 has-[>[data-slot=field-content]]:items-start *:data-[slot=field-label]:flex-auto *:data-[slot=input]:flex-1 pointer-fine:has-[>[data-slot=field-content]]:[&>:is([role=checkbox],[role=radio])]:mt-0.5",
      responsive: [
        stackedField,
        "@md/field-group:[&>:where(:not(.sr-only,[role=checkbox],[role=radio],[role=switch]))]:w-auto @md/field-group:flex-row @md/field-group:items-center @md/field-group:gap-3 @md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:*:data-[slot=field-label]:flex-auto @md/field-group:*:data-[slot=input]:flex-1 @md/field-group:pointer-fine:has-[>[data-slot=field-content]]:[&>:is([role=checkbox],[role=radio])]:mt-0.5",
      ],
    },
  },
  defaultVariants: {
    orientation: "vertical",
  },
});

/**
 * One form field (`role="group"`): its label, control, description and error.
 * `orientation` is `"vertical"` (default), `"horizontal"` or `"responsive"`,
 * which turns horizontal once the surrounding {@link FieldGroup} is at least
 * 28rem (`@md` container) wide.
 */
function Field({
  className,
  orientation = "vertical",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof fieldVariants>) {
  return (
    <div
      className={cn(fieldVariants({ orientation }), className)}
      data-orientation={orientation}
      data-slot="field"
      role="group"
      {...props}
    />
  );
}

/**
 * Groups a field's label and description beside a control, e.g. next to a
 * checkbox.
 */
function FieldContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "group/field-content flex min-w-0 flex-1 flex-col gap-0.5 leading-5",
        className,
      )}
      data-slot="field-content"
      {...props}
    />
  );
}

/** Names a control via `htmlFor`. Wrap a whole {@link Field} for a choice card. */
const FieldLabel = ({
  children,
  className,
  optional,
  required,
  ...props
}: React.ComponentProps<typeof Label> & {
  /** Localized hint beside the label, omitted when required. */
  optional?: string;
  /** Shows a muted asterisk. Set `required` on the control for validation. */
  required?: boolean;
}) => {
  return (
    <Label
      className={cn(
        "group/field-label peer/field-label w-fit leading-5 group-data-[disabled=true]/field:cursor-not-allowed group-data-[disabled=true]/field:opacity-50",
        "has-[>[data-slot=field]]:not-has-data-checked:bg-card has-[>[data-slot=field]]:text-card-foreground has-[>[data-slot=field]]:cursor-pointer has-[>[data-slot=field]]:rounded-md has-[>[data-slot=field]]:border has-[>[data-slot=field]]:shadow-xs has-[>[data-slot=field][data-disabled=true]]:cursor-not-allowed *:data-[slot=field]:p-3",
        "has-[>[data-slot=field]]:not-has-[:disabled,[data-disabled],[data-checked]]:hover:border-input has-data-checked:border-primary/50 has-data-checked:bg-primary/5 dark:has-data-checked:bg-primary/10 has-[>[data-slot=field]]:ease-fluid has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col has-[>[data-slot=field]]:transition-[background-color,border-color] has-[>[data-slot=field]]:duration-150 motion-reduce:transition-none",
        required && "gap-0.5",
        className,
      )}
      data-slot="field-label"
      {...props}
    >
      {children}
      {required ? (
        <span aria-hidden className="text-muted-foreground font-normal">
          *
        </span>
      ) : optional ? (
        <span className="text-muted-foreground text-xs font-normal">
          {optional}
        </span>
      ) : null}
    </Label>
  );
};

/** A label-styled title for a field whose control has its own label. */
function FieldTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex w-fit min-w-0 items-center gap-1.5 text-sm leading-5 font-medium wrap-anywhere group-data-[disabled=true]/field:opacity-50",
        className,
      )}
      data-slot="field-label"
      {...props}
    />
  );
}

/** Help text under the field. */
function FieldDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      className={cn(
        "text-muted-foreground min-w-0 text-start text-sm leading-relaxed font-normal wrap-anywhere group-data-[disabled=true]/field:opacity-60 [[data-slot=field-legend]+&]:-mt-1.5",
        "[&>a:hover]:text-primary [&>a]:underline [&>a]:underline-offset-4",
        className,
      )}
      data-slot="field-description"
      {...props}
    />
  );
}

/** A divider between fields, with optional centered text such as "or". */
function FieldSeparator({
  children,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn("flex min-w-0 items-center gap-3 text-sm", className)}
      data-content={!!children}
      data-slot="field-separator"
      {...props}
    >
      <Separator className="flex-1" />
      {!!children && (
        <>
          <span
            className="text-muted-foreground min-w-0 text-center wrap-anywhere"
            data-slot="field-separator-content"
          >
            {children}
          </span>
          <Separator aria-hidden className="flex-1" />
        </>
      )}
    </div>
  );
}

const errorEase = [0.22, 1, 0.36, 1] as const;

const FieldErrorPanel = ({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) => {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  const collapsed = reduced
    ? { opacity: 0 }
    : { gridTemplateRows: "0fr", opacity: 0, y: -4 };

  return (
    <div
      className={cn(
        // Fold the gap into the panel so removing it leaves no final jump.
        "text-destructive min-w-0 text-sm leading-relaxed font-normal wrap-anywhere [[data-layout=split]>&]:mt-0! [[data-slot=field-set]>&]:-mt-4 [[data-slot=field]:not([data-layout=split])>&]:-mt-2",
        className,
      )}
      data-slot="field-error"
      role="alert"
      {...props}
      inert={!present || undefined}
    >
      <MotionFeatures>
        <m.div
          animate={{ gridTemplateRows: "1fr", opacity: 1, y: 0 }}
          className="grid"
          exit={{
            ...collapsed,
            transition: { duration: 0.15, ease: errorEase },
          }}
          initial={collapsed}
          transition={{
            duration: reduced ? 0.15 : 0.22,
            ease: errorEase,
            opacity: { duration: 0.15 },
          }}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="flex items-start gap-1.5 pt-2">
              <WarningCircleIcon
                aria-hidden
                className="mt-1 size-4 shrink-0"
                weight="duotone"
              />
              <div className="min-w-0 flex-1">
                {typeof children === "string" ? (
                  <GlidingStepText>{children}</GlidingStepText>
                ) : (
                  children
                )}
              </div>
            </div>
          </div>
        </m.div>
      </MotionFeatures>
    </div>
  );
};

/**
 * Announces the field error and folds it away when cleared. Keep this mounted
 * while valid so the panel can finish closing. Children take precedence over
 * `errors`, whose distinct messages are listed in order.
 */
function FieldError({
  children,
  errors,
  ...props
}: React.ComponentProps<"div"> & {
  errors?: (undefined | { message?: string })[];
}) {
  const messages = [
    ...new Set(
      errors?.flatMap(error => (error?.message ? [error.message] : [])),
    ),
  ];
  const content =
    children ??
    (messages.length > 1 ? (
      <ul className="ms-4 flex list-disc flex-col gap-1">
        {messages.map(message => (
          <li key={message}>{message}</li>
        ))}
      </ul>
    ) : (
      messages[0]
    ));

  return (
    <AnimatePresence initial={false}>
      {content && <FieldErrorPanel {...props}>{content}</FieldErrorPanel>}
    </AnimatePresence>
  );
}

export {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
};
