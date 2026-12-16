import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "cn";
import React from "react";

/**
 * A muted outer surface that frames one or more {@link FramePanel}s with a
 * header and footer; renders a `div` (or your `render`). In dark mode the
 * muted tint is lighter, so the frame lifts just above the page and stays a
 * step below its panels; at full strength it would match them.
 */
function Frame({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn(
          "group/frame bg-muted/50 text-card-foreground ring-foreground/10 dark:bg-muted/20 flex flex-col rounded-xl p-1 text-sm ring-1",
          className,
        ),
      },
      props,
    ),
    render,
    state: { slot: "frame" },
  });
}

/** The frame's top area for its title, description and action. */
function FrameHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "grid min-h-12 auto-rows-min items-center gap-x-3 px-3 py-2 has-data-[slot=frame-action]:grid-cols-[1fr_auto]",
        className,
      )}
      data-slot="frame-header"
      {...props}
    />
  );
}

/** The frame's heading. */
function FrameTitle({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn(
          "text-foreground col-start-1 text-sm leading-normal font-semibold tracking-tight text-balance",
          className,
        ),
      },
      props,
    ),
    render,
    state: { slot: "frame-title" },
  });
}

/** Secondary text under the title. */
function FrameDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      className={cn(
        "text-muted-foreground col-start-1 text-sm leading-relaxed text-pretty",
        className,
      )}
      data-slot="frame-description"
      {...props}
    />
  );
}

/** A control in the header's end corner. */
function FrameAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "col-start-2 row-span-2 row-start-1 flex items-center gap-2 self-center justify-self-end",
        className,
      )}
      data-slot="frame-action"
      {...props}
    />
  );
}

/**
 * The raised card inside a {@link Frame}; its children are separated by
 * borders, and `Item`s inside it lose their own borders.
 */
function FramePanel({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn(
          "bg-card text-card-foreground ring-foreground/10 [&>*:not(:last-child)]:border-border flex flex-1 flex-col overflow-hidden rounded-lg shadow-xs ring-1 [&>*:not(:last-child)]:border-b [&>[data-slot=item]]:rounded-none [&>[data-slot=item]]:border-x-0 [&>[data-slot=item]]:border-t-0 [&>[data-slot=item]:last-child]:border-b-0",
          className,
        ),
      },
      props,
    ),
    render,
    state: { slot: "frame-panel" },
  });
}

/** The frame's bottom area. */
function FrameFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "text-muted-foreground px-3 py-2 text-sm leading-relaxed text-pretty",
        className,
      )}
      data-slot="frame-footer"
      {...props}
    />
  );
}

export {
  Frame,
  FrameAction,
  FrameDescription,
  FrameFooter,
  FrameHeader,
  FramePanel,
  FrameTitle,
};
