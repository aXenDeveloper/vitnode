import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import { cn } from "cn";
import React from "react";

import { Switch } from "./switch";

/**
 * Groups the delivery channels of one notification type. Omit unsupported
 * channels. The grid fits the available panel width, including in a sidebar.
 * @example
 * <NotificationPreferences label="Replies">
 *   <NotificationPreferenceChannel label="Push" checked={push} onCheckedChange={setPush} />
 * </NotificationPreferences>
 */
export const NotificationPreferences = ({
  children,
  className,
  label,
}: {
  /** A channel for each supported delivery method. */
  children: React.ReactNode;
  /** Additional classes on the fieldset. */
  className?: string;
  /** Accessible group name, usually the visible notification type above it. */
  label: string;
}) => (
  <fieldset
    className={cn("min-w-0", className)}
    data-slot="notification-preferences"
  >
    <legend className="sr-only">{label}</legend>
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-3">
      {children}
    </div>
  </fieldset>
);

/** A controlled delivery switch with a separate area for a frequency selector. */
export const NotificationPreferenceChannel = ({
  checked,
  children,
  description,
  disabled,
  icon: Icon,
  label,
  onCheckedChange,
}: {
  /** Whether this delivery channel is active. */
  checked: boolean;
  /** Optional secondary control or status. Supply its own label and disabled state. */
  children?: React.ReactNode;
  /** Delivery details announced with the switch. */
  description?: string;
  /** Prevent changes to the switch for a locked channel. */
  disabled?: boolean;
  /** Decorative channel icon. */
  icon?: PhosphorIcon;
  /** Visible name of this delivery method. */
  label: string;
  /** Called with the requested state. The caller owns persistence. */
  onCheckedChange: (checked: boolean) => void;
}) => {
  const id = React.useId();
  const descriptionId = `${id}-description`;

  return (
    <div
      className={cn(
        "bg-card flex min-w-0 flex-col gap-2 rounded-xl border p-3 text-sm wrap-anywhere transition-colors duration-150 motion-reduce:transition-none",
        checked && "border-primary/35",
      )}
      data-slot="notification-preference-channel"
    >
      <div className="flex items-center gap-3">
        <label
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 font-medium",
            !disabled && "cursor-pointer",
          )}
          htmlFor={id}
        >
          {Icon ? (
            <Icon
              aria-hidden
              className={cn(
                "size-4 shrink-0",
                checked ? "text-primary" : "text-muted-foreground",
              )}
              weight="duotone"
            />
          ) : null}
          {label}
        </label>
        <Switch
          aria-describedby={description ? descriptionId : undefined}
          checked={checked}
          disabled={disabled}
          id={id}
          onCheckedChange={onCheckedChange}
        />
      </div>
      {description ? (
        <p className="text-muted-foreground leading-relaxed" id={descriptionId}>
          {description}
        </p>
      ) : null}
      {children ? <div className="mt-auto min-w-0 pt-1">{children}</div> : null}
    </div>
  );
};
