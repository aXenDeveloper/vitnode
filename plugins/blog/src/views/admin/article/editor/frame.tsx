import {
  Frame,
  FrameAction,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@vitnode/core/components/ui/frame";
import { cn } from "cn";
import React from "react";

/**
 * A titled `Frame` section of the article editor: icon, title, optional
 * description and header action, with the content in a padded panel.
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
    <Frame
      aria-labelledby={titleId}
      className={cn("w-full", className)}
      render={<section />}
    >
      <FrameHeader>
        <FrameTitle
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
        </FrameTitle>
        {description ? (
          <FrameDescription>{description}</FrameDescription>
        ) : null}
        {action ? <FrameAction>{action}</FrameAction> : null}
      </FrameHeader>
      <FramePanel>
        <div className={cn("flex flex-col gap-4 p-4", panelClassName)}>
          {children}
        </div>
      </FramePanel>
    </Frame>
  );
};
