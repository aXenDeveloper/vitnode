import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "cn";
import React from "react";

const surfaces = {
  default: {
    frame:
      "bg-muted text-foreground ring-border/50 dark:bg-card dark:text-card-foreground",
    panel:
      "bg-card text-card-foreground ring-border shadow-sm dark:bg-popover dark:text-popover-foreground",
  },
  secondary: {
    frame: "bg-border/70 text-foreground ring-border/60 dark:bg-background",
    panel:
      "bg-background text-foreground ring-border dark:bg-card dark:text-card-foreground",
  },
};

const CardVariantContext =
  React.createContext<keyof typeof surfaces>("default");

const usePanelStyle = () => {
  const variant = React.use(CardVariantContext);
  return cn(
    "ease-fluid min-w-0 flex-1 rounded-lg ring-1 transition-[background-color,box-shadow] duration-150 motion-reduce:transition-none",
    surfaces[variant].panel,
  );
};

/** Layout and selection options for Card, in addition to standard div props. */
type CardProps = useRender.ComponentProps<"div"> & {
  /** Stretch a direct link or button in CardTitle across the surface. */
  interactive?: boolean;
  /** Adds a neutral fill and outline. Set aria-pressed or aria-current on the control too. */
  selected?: boolean;
  /** Use 12px body insets instead of 16px. */
  size?: "default" | "sm";
  /** Use the raised default body or a flatter secondary surface with a fine outline. */
  variant?: keyof typeof surfaces;
};

/**
 * A standalone summary, choice or widget. The header and footer sit on the frame around the inset body.
 * Use `render` for a semantic container such as an article or list item.
 *
 * @example
 * <Card interactive>
 *   <CardHeader>
 *     <CardTitle render={<h3 />}><a href="/reports">Reports</a></CardTitle>
 *   </CardHeader>
 *   <CardContent>Review reported posts.</CardContent>
 * </Card>
 */
function Card({
  className,
  interactive = false,
  render,
  selected = false,
  size = "default",
  variant = "default",
  ...props
}: CardProps) {
  const element = useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn(
          "group/card flex min-w-0 flex-col rounded-xl text-sm wrap-anywhere",
          size === "sm"
            ? "[--card-gap:--spacing(2)] [--card-spacing:--spacing(3)]"
            : "[--card-gap:--spacing(3)] [--card-spacing:--spacing(4)]",
          "p-1 ring-1 [&>[data-slot=card-content]+[data-slot=card-content]]:mt-(--card-gap) [&>img]:rounded-lg",
          selected
            ? "bg-accent text-accent-foreground ring-foreground/25 forced-colors:outline-2 forced-colors:outline-[Highlight]"
            : surfaces[variant].frame,
          "ease-fluid transition-[background-color,box-shadow,translate] duration-150 motion-reduce:transition-none",
          interactive && [
            "has-[[data-slot=card-title]>:focus-visible]:outline-ring relative isolate hover:shadow-sm has-[[data-slot=card-title]>:focus-visible]:outline-2 has-[[data-slot=card-title]>:focus-visible]:outline-offset-2 motion-safe:hover:-translate-y-0.5 motion-safe:has-[[data-slot=card-title]>:active]:translate-y-0",
            // The title's pseudo-element covers the card. Other controls sit above it.
            "[&_[data-slot=card-title]>:is(a,button)]:static [&_[data-slot=card-title]>:is(a,button)]:cursor-pointer [&_[data-slot=card-title]>:is(a,button)]:outline-none [&_[data-slot=card-title]>:is(a,button)]:after:absolute [&_[data-slot=card-title]>:is(a,button)]:after:inset-0 [&_[data-slot=card-title]>:is(a,button)]:after:z-1",
            "[&_:where(a,button,input,select,textarea,label,summary,[role=button]):not([data-slot=card-title]>*)]:relative [&_:where(a,button,input,select,textarea,label,summary,[role=button]):not([data-slot=card-title]>*)]:z-2",
          ],
          className,
        ),
      },
      props,
    ),
    render,
    state: { interactive, selected, size, slot: "card", variant },
  });
  return <CardVariantContext value={variant}>{element}</CardVariantContext>;
}

/** Holds an optional leading CardIcon, title, description and trailing action. */
function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "group/card-header @container/card-header grid min-h-10 min-w-0 auto-rows-min grid-cols-[minmax(0,1fr)] content-center items-center gap-x-2 gap-y-0.5 px-(--card-gap) py-2 has-[>[data-slot=card-icon]]:grid-cols-[auto_minmax(0,1fr)] [.border-b]:pb-(--card-spacing)",
        className,
      )}
      data-slot="card-header"
      {...props}
    />
  );
}

/** A leading icon, logo or avatar in CardHeader. */
function CardIcon({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "text-primary col-start-1 row-start-1 grid size-4 place-items-center overflow-hidden [&>svg:not([class*='size-'])]:size-4",
        className,
      )}
      data-slot="card-icon"
      {...props}
    />
  );
}

/** The title. Pass a heading to `render` to match the page's heading level. */
function CardTitle({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn(
          "min-w-0 text-sm leading-5 font-semibold text-balance",
          className,
        ),
      },
      props,
    ),
    render,
    state: { slot: "card-title" },
  });
}

/** Secondary text under the title. */
function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "text-muted-foreground min-w-0 text-sm leading-relaxed text-pretty group-has-data-[slot=card-icon]/card-header:col-start-2",
        className,
      )}
      data-slot="card-description"
      {...props}
    />
  );
}

/** A control or status at the end of the header, independent of the title target. */
function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-2",
        // Leave room for an icon, a short title and an action in one row.
        "@max-[13rem]/card-header:col-span-full @max-[13rem]/card-header:pt-1",
        "@min-[13rem]/card-header:col-start-2 @min-[13rem]/card-header:row-start-1 @min-[13rem]/card-header:justify-self-end @min-[13rem]/card-header:group-has-data-[slot=card-description]/card-header:row-end-3 @min-[13rem]/card-header:group-has-data-[slot=card-description]/card-header:self-start @min-[13rem]/card-header:group-has-data-[slot=card-icon]/card-header:col-start-3",
        className,
      )}
      data-slot="card-action"
      {...props}
    />
  );
}

/** The padded inset body. Use CardPanel when the children supply their own padding. */
function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(usePanelStyle(), "p-(--card-spacing)", className)}
      data-slot="card-content"
      {...props}
    />
  );
}

/**
 * An unpadded inset panel for a Card. Direct children share dividers and
 * Items sit flush against the edges. Pass a list to `render` for list rows.
 */
function CardPanel({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn(
          usePanelStyle(),
          "[&>*:not(:last-child)]:border-border flex flex-col overflow-hidden [&>*:not(:last-child)]:border-b [&>[data-slot=item]]:rounded-none [&>[data-slot=item]]:border-x-0 [&>[data-slot=item]]:border-t-0 [&>[data-slot=item]:last-child]:border-b-0",
          className,
        ),
      },
      props,
    ),
    render,
    state: { slot: "card-panel" },
  });
}

/** A wrapping row of metadata and actions. Place last, directly inside Card. */
function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "text-muted-foreground relative mt-auto flex min-w-0 flex-wrap items-center gap-2 px-(--card-gap) py-2 text-xs leading-5",
        className,
      )}
      data-slot="card-footer"
      {...props}
    />
  );
}

export {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardIcon,
  CardPanel,
  type CardProps,
  CardTitle,
};
