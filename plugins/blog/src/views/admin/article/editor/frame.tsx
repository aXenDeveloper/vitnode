import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { cn } from "cn";
import React from "react";

/**
 * A titled article editor card with an icon, optional description, header
 * action and padded panel.
 */
export const EditorFrame = ({
  action,
  children,
  className,
  description,
  icon: Icon,
  panelClassName,
  title,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  description?: React.ReactNode;
  icon: React.ElementType<{
    "aria-hidden"?: boolean;
    className?: string;
    weight?: "duotone";
  }>;
  panelClassName?: string;
  title: React.ReactNode;
}) => {
  const titleId = React.useId();

  return (
    <Card
      aria-labelledby={titleId}
      className={cn("w-full", className)}
      render={<section />}
      variant="secondary"
    >
      <CardHeader>
        <CardTitle
          className="flex items-center gap-2"
          id={titleId}
          render={<h2 />}
        >
          <Icon
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
            weight="duotone"
          />
          {title}
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardPanel>
        <div className={cn("flex flex-col gap-4 p-4", panelClassName)}>
          {children}
        </div>
      </CardPanel>
    </Card>
  );
};
