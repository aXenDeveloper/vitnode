import {
  CheckCircleIcon,
  InfoIcon,
  WarningIcon,
  XCircleIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

const ALERT_VARIANTS: Record<
  "default" | "destructive" | "info" | "success" | "warning",
  {
    Icon: null | typeof InfoIcon;
    icon: string;
    role: "alert" | "status";
    surface: string;
  }
> = {
  default: {
    surface: "border-border bg-card text-card-foreground",
    icon: "text-muted-foreground",
    Icon: null,
    role: "status",
  },
  info: {
    surface: "border-transparent bg-primary/5 dark:bg-primary/10",
    icon: "text-primary",
    Icon: InfoIcon,
    role: "status",
  },
  success: {
    surface: "border-transparent bg-success-soft",
    icon: "text-success",
    Icon: CheckCircleIcon,
    role: "status",
  },
  warning: {
    surface: "border-transparent bg-warn-soft",
    icon: "text-warn",
    Icon: WarningIcon,
    role: "alert",
  },
  destructive: {
    surface: "border-transparent bg-destructive-soft",
    icon: "text-destructive",
    Icon: XCircleIcon,
    role: "alert",
  },
};

/** The look and meaning of an {@link Alert}. */
export type AlertVariant = keyof typeof ALERT_VARIANTS;

/**
 * A callout box for a message. `variant` (default `"default"`) sets its colors
 * and icon; `warning` and `destructive` use `role="alert"`, the rest
 * `role="status"`. `icon` replaces the variant's icon, and `null` hides it.
 */
function Alert({
  className,
  variant = "default",
  icon,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  icon?: React.ReactNode;
  variant?: AlertVariant;
}) {
  const { surface, icon: iconClassName, Icon, role } = ALERT_VARIANTS[variant];
  const resolvedIcon =
    icon === undefined ? Icon && <Icon aria-hidden weight="duotone" /> : icon;

  return (
    <div
      className={cn(
        "group/alert text-foreground relative flex w-full gap-2 rounded-xl border p-3 text-start text-sm has-data-[slot=alert-action]:pe-12",
        surface,
        className,
      )}
      data-slot="alert"
      data-variant={variant}
      role={role}
      {...props}
    >
      {resolvedIcon !== null && (
        <span
          aria-hidden="true"
          className={cn(
            "flex h-5 shrink-0 items-center [&_svg]:size-4",
            iconClassName,
          )}
          data-slot="alert-icon"
        >
          {resolvedIcon}
        </span>
      )}
      <div
        className="flex min-w-0 flex-1 flex-col gap-0.5 wrap-anywhere"
        data-slot="alert-content"
      >
        {children}
      </div>
    </div>
  );
}

/** The alert's heading line. */
function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "[&_a]:hover:text-foreground font-medium text-balance [&_a]:underline [&_a]:underline-offset-4",
        className,
      )}
      data-slot="alert-title"
      {...props}
    />
  );
}

/** The alert's body text. */
function AlertDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "text-muted-foreground [&_a]:hover:text-foreground text-sm leading-relaxed text-pretty empty:hidden [&_a]:underline [&_a]:underline-offset-4 [&_p:not(:last-child)]:mb-4",
        className,
      )}
      data-slot="alert-description"
      {...props}
    />
  );
}

/**
 * A control pinned to the alert's top-right (end) corner, such as a dismiss
 * button.
 */
function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("absolute end-3 top-2.5", className)}
      data-slot="alert-action"
      {...props}
    />
  );
}

export { Alert, AlertAction, AlertDescription, AlertTitle };
