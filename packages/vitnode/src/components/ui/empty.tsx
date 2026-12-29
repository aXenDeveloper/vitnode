import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

/** Centers an empty state. Add `border` for a dashed frame or `min-h-full p-0` to fill a panel. */
function Empty({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "[&:is(.border,.border-2)]:bg-background [&:is(.border,.border-2)]:text-foreground dark:[&:is(.border,.border-2)]:bg-foreground/2 flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-5 rounded-xl border-dashed px-4 py-8 sm:px-6 sm:py-12 text-center text-sm",
        className,
      )}
      data-slot="empty"
      {...props}
    />
  );
}

/** Holds the media, title and description. */
function EmptyHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex w-full max-w-108 min-w-0 flex-col items-center gap-1.5",
        className,
      )}
      data-slot="empty-header"
      {...props}
    />
  );
}

const emptyMediaVariants = cva(
  "flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        icon: "bg-card text-muted-foreground mb-3 size-11 rounded-lg border shadow-xs [&_svg:not([class*='size-'])]:size-5",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/**
 * An illustration or icon. `variant` is `"default"` or `"icon"`, which puts the
 * icon on a raised tile. It defaults to `"default"`.
 */
function EmptyMedia({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof emptyMediaVariants>) {
  return (
    <div
      className={cn(emptyMediaVariants({ variant, className }))}
      data-slot="empty-icon"
      data-variant={variant}
      {...props}
    />
  );
}

/** The empty state's heading. */
function EmptyTitle({
  className,
  render,
  ...props
}: useRender.ComponentProps<"h3">) {
  return useRender({
    defaultTagName: "h3",
    props: mergeProps<"h3">(
      {
        className: cn(
          "max-w-full text-base font-semibold text-balance wrap-anywhere",
          className,
        ),
      },
      props,
    ),
    render,
    state: {
      slot: "empty-title",
    },
  });
}

/** Explains why it is empty or what to do next. */
function EmptyDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "text-muted-foreground [&>a:hover]:text-primary max-w-full text-sm/relaxed text-pretty wrap-anywhere [&>a]:underline [&>a]:underline-offset-4",
        className,
      )}
      data-slot="empty-description"
      {...props}
    />
  );
}

/** Centers actions in a row and wraps them when space runs out. */
function EmptyContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex w-full max-w-108 min-w-0 flex-wrap items-center justify-center gap-2 text-sm text-balance pointer-coarse:gap-y-3",
        className,
      )}
      data-slot="empty-content"
      {...props}
    />
  );
}

export {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
};
