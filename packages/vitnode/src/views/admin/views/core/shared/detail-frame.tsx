import { cn } from "cn";
import React from "react";

import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";

/** A titled section: icon, title, description and an action. */
export const DetailFrame = ({
  action,
  children,
  contentClassName,
  description,
  icon: Icon,
  title,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
  contentClassName?: string;
  description?: React.ReactNode;
  icon: React.ElementType<{ className?: string; weight?: "duotone" }>;
  title: React.ReactNode;
}) => {
  const titleId = React.useId();

  return (
    <Card
      aria-labelledby={titleId}
      className="w-full"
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
        <div className={cn("p-4", contentClassName)}>{children}</div>
      </CardPanel>
    </Card>
  );
};
