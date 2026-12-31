import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import { cn } from "cn";
import React from "react";

import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardIcon,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";
import { SettingsRow } from "@/components/ui/settings-row";
import { Skeleton } from "@/components/ui/skeleton";

export { SettingsRow };

/** A row of a settings card; the card brings the horizontal padding. */
export const SETTINGS_ROW = "flex w-full items-center gap-3 py-3 text-start";

/** A {@link SettingsRow} still loading, in the same place and size. */
export const SettingsRowSkeleton = ({
  control,
  icon,
  media = "size-9 rounded-full",
  stacked,
}: Pick<React.ComponentProps<typeof SettingsRow>, "icon" | "stacked"> & {
  /** Size classes of the control. Defaults to a switch. */
  control?: string;
  /** Size classes of the leading avatar or logo of a row without an `icon`. */
  media?: string;
}) => (
  <SettingsRow
    aria-hidden
    description={<Skeleton className="my-0.5 h-4.5 w-64 max-w-full" />}
    icon={icon}
    label={<Skeleton className="h-4.75 w-40 max-w-full" />}
    media={<Skeleton className={media} />}
    stacked={stacked}
  >
    <Skeleton
      className={
        control ?? "h-5 w-8 rounded-full pointer-coarse:h-6 pointer-coarse:w-10"
      }
    />
  </SettingsRow>
);

/** The DOM id of a section, which the settings search links to. */
export const settingsSectionId = (section: string) => `settings-${section}`;

/** A searchable group of settings in a titled card. */
export const SettingsGroup = ({
  action,
  children,
  description,
  footer,
  icon: Icon,
  list = true,
  section,
  title,
  tone = "default",
  ...props
}: Omit<React.ComponentProps<"section">, "title"> & {
  /** A control at the end of the heading. */
  action?: React.ReactNode;
  /** Shown under `title`; ignored without one. */
  description?: React.ReactNode;
  /** A note or a button under the card. */
  footer?: React.ReactNode;
  /** The section icon beside the title. */
  icon?: PhosphorIcon;
  /** Renders the card as a `ul` of `li` rows. Turn off for other content. */
  list?: boolean;
  /** Makes the section a target of the settings search. */
  section?: string;
  title?: React.ReactNode;
  tone?: "danger" | "default";
}) => {
  const titleId = React.useId();

  return (
    <Card
      render={<section {...props} />}
      aria-labelledby={title ? titleId : undefined}
      className="scroll-mt-36 outline-none md:scroll-mt-24"
      id={section ? settingsSectionId(section) : undefined}
      tabIndex={section ? -1 : undefined}
    >
      {title ? (
        <CardHeader>
          {Icon && (
            <CardIcon>
              <Icon aria-hidden weight="duotone" />
            </CardIcon>
          )}
          <CardTitle
            className={cn(
              "flex items-center gap-2",
              tone === "danger" && "text-destructive",
            )}
            id={titleId}
            // `render` puts the text inside the heading.
            // react-doctor-disable-next-line react-doctor/heading-has-content
            render={<h2 />}
          >
            {title}
          </CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
          {action && <CardAction>{action}</CardAction>}
        </CardHeader>
      ) : null}
      <CardPanel
        className={cn(
          // `clip` lets the column headings of a long table stick to the page.
          "@container overflow-clip px-4 shadow-none sm:px-5",
          tone === "danger" && "ring-destructive/30",
        )}
        data-slot="settings-card"
        render={list ? <ul /> : <div />}
      >
        {children}
      </CardPanel>
      {footer ? (
        <CardFooter className="text-sm leading-relaxed text-pretty">
          {footer}
        </CardFooter>
      ) : null}
    </Card>
  );
};

export interface SettingsFact {
  /** Read out only to screen readers when the value speaks for itself. */
  hideLabel?: boolean;
  label: string;
  value: React.ReactNode;
}

/** A row's details on one line, separated by dots; one per line on phones. */
export const SettingsFacts = ({ facts }: { facts: SettingsFact[] }) => (
  <dl className="flex flex-col sm:flex-row sm:flex-wrap">
    {facts.map(({ hideLabel, label, value }) => (
      <div
        className="sm:not-last:after:mx-1.5 sm:not-last:after:content-['·']"
        key={label}
      >
        <dt className={hideLabel ? "sr-only" : "me-1 inline"}>{label}</dt>
        <dd className="inline wrap-anywhere tabular-nums">{value}</dd>
      </div>
    ))}
  </dl>
);
