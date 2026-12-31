import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import { cn } from "cn";
import React from "react";

interface ControlProps {
  "aria-describedby": string | undefined;
  id: string;
}

/** One setting inside a list, with optional leading media and trailing controls. */
export type SettingsRowProps = Omit<React.ComponentProps<"li">, "children"> & {
  /** Render a single labelled control with the supplied props, or pass actions or a status directly. */
  children?: React.ReactNode | ((props: ControlProps) => React.ReactNode);
  /** Supporting text, linked to a control rendered by the callback. */
  description?: React.ReactNode;
  /** Override the description ID to refer to it from a custom control. */
  descriptionId?: string;
  /** Decorative icon. Takes precedence over media. */
  icon?: PhosphorIcon;
  /** Visible name of the setting. */
  label: React.ReactNode;
  /** ID of the control activated by clicking the label. Generated for a render callback. */
  labelFor?: string;
  /** ID for a control that uses aria-labelledby. */
  labelId?: string;
  /** Leading avatar or provider logo. The description stays beside it in narrow rows. */
  media?: React.ReactNode;
  /**
   * Move wide controls below the description when the row is narrow. `"wide"`
   * keeps them there for longer, for two or three buttons.
   */
  stacked?: "wide" | boolean;
};

/**
 * Keeps a short control beside the label while the description wraps below
 * both in narrow lists. The caller owns control state and persistence.
 *
 * @example
 * <ul>
 *   <SettingsRow label="Play a sound" description="When a new reply arrives">
 *     {props => <Switch {...props} />}
 *   </SettingsRow>
 * </ul>
 */
export const SettingsRow = ({
  children,
  className,
  description,
  descriptionId,
  icon: Icon,
  label,
  labelFor,
  labelId,
  media,
  stacked = false,
  ...props
}: SettingsRowProps) => {
  const id = React.useId();
  const hasMedia = Boolean(Icon ?? media);
  const isMedia = hasMedia && !Icon;
  const controlId =
    labelFor ?? (typeof children === "function" ? id : undefined);
  const hintId = descriptionId ?? `${id}-description`;
  const Label = controlId ? "label" : "span";
  const actions =
    typeof children === "function"
      ? children({
          "aria-describedby": description ? hintId : undefined,
          id: labelFor ?? id,
        })
      : children;

  return (
    <li
      className={cn("@container/setting min-w-0 py-3 text-start", className)}
      data-slot="settings-row"
      {...props}
    >
      <div
        className={cn(
          "grid min-w-0 items-center gap-x-3 gap-y-2",
          hasMedia
            ? "grid-cols-[auto_minmax(0,1fr)_auto]"
            : "grid-cols-[minmax(0,1fr)_auto]",
        )}
      >
        {Icon ? (
          <span className="bg-muted text-muted-foreground grid size-8 place-items-center rounded-lg">
            <Icon aria-hidden className="size-4" weight="duotone" />
          </span>
        ) : (
          media
        )}
        <div
          className={cn(
            "flex min-w-0 flex-col gap-1",
            !isMedia && "@max-sm/setting:contents",
            !actions && "col-span-2",
            stacked && "@max-lg/setting:col-span-2",
            stacked === "wide" && "@max-2xl/setting:col-span-2",
          )}
        >
          <Label
            className={cn(
              "text-foreground flex w-fit max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-snug font-medium wrap-anywhere",
              (stacked || !actions) && "@max-sm/setting:col-span-2",
              controlId && "cursor-pointer",
            )}
            data-slot="settings-row-label"
            htmlFor={controlId}
            id={labelId}
          >
            {label}
          </Label>
          {description ? (
            <div
              className="text-muted-foreground text-sm leading-relaxed text-pretty wrap-anywhere @max-sm/setting:col-span-full"
              data-slot="settings-row-description"
              id={hintId}
            >
              {description}
            </div>
          ) : null}
        </div>
        {actions ? (
          <div
            className={cn(
              "flex min-w-0 flex-wrap items-center gap-2",
              stacked === "wide"
                ? "@max-2xl/setting:col-span-full @2xl/setting:justify-end"
                : "@lg/setting:justify-end",
              stacked
                ? "@max-lg/setting:col-span-full"
                : "@max-sm/setting:col-start-[-2] @max-sm/setting:row-start-1",
            )}
            data-slot="settings-row-actions"
          >
            {actions}
          </div>
        ) : null}
      </div>
    </li>
  );
};
