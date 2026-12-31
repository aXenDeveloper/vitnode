import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "cn";
import React from "react";

import { EmptyStack, type EmptyIllustration } from "./empty-stack";

export type { EmptyIllustration } from "./empty-stack";

type EmptySize = "sm" | "default" | "lg";
const EmptyContext = React.createContext<EmptySize | "alert">("default");

/** Centers a loaded empty state. Use a border for standalone lists and omit it in a card. */
function Empty({
  className,
  size = "default",
  ...props
}: React.ComponentProps<"div"> & {
  /** Scales the illustration, spacing and text together. Use sm for widgets and lg for whole pages. */
  size?: EmptySize;
}) {
  return (
    <EmptyContext value={props.role === "alert" ? "alert" : size}>
      <div
        className={cn(
          "group/empty [&:is(.border,.border-2)]:bg-card [&:is(.border,.border-2)]:text-card-foreground relative isolate flex w-full min-w-0 flex-1 flex-col items-center justify-center rounded-xl text-center text-sm",
          size === "sm"
            ? "gap-3 px-3 py-4"
            : size === "lg"
              ? "gap-6 px-4 py-9 sm:py-14"
              : "gap-5 px-6 py-10",
          className,
        )}
        data-slot="empty"
        data-size={size}
        {...props}
      />
    </EmptyContext>
  );
}

/** Holds the media, title and description. */
function EmptyHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex w-full max-w-108 flex-col items-center gap-1 group-data-[size=lg]/empty:gap-2",
        className,
      )}
      data-slot="empty-header"
      {...props}
    />
  );
}

/** Displays custom media as supplied or embeds a decorative icon in a themed illustration. Alerts keep a single tile. */
function EmptyMedia({
  children,
  className,
  variant = "default",
  illustration = "list",
  ...props
}: React.ComponentProps<"div"> & {
  /** Pass icon for a contextual drawing, or default for an avatar or custom illustration. */
  variant?: "default" | "icon" | null;
  /** Artwork behind the icon. Use none for a single raised icon tile. */
  illustration?: EmptyIllustration | "none";
}) {
  const size = React.use(EmptyContext);
  const stack =
    variant === "icon" && size !== "alert" && illustration !== "none";
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0",
        stack
          ? [
              "mb-2 aspect-2/1 w-full before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:bg-[radial-gradient(circle,var(--muted-foreground)_1px,transparent_1px)] before:mask-[radial-gradient(ellipse_52%_54%_at_50%_26%,black,transparent)] before:bg-size-[15px_15px] before:opacity-30",
              size === "sm"
                ? "max-w-32 before:opacity-15"
                : size === "lg"
                  ? "max-w-72 sm:mb-4 sm:max-w-84"
                  : "max-w-56",
            ]
          : variant === "icon" &&
              "bg-card text-muted-foreground mb-3 size-11 rounded-lg border shadow-xs [&_svg:not([class*='size-'])]:size-5",
        className,
      )}
      data-slot="empty-icon"
      data-illustration={stack ? illustration : undefined}
      data-variant={variant}
      {...props}
    >
      {stack ? (
        <EmptyStack illustration={illustration}>{children}</EmptyStack>
      ) : (
        children
      )}
    </div>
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
          "max-w-full text-base font-semibold text-balance wrap-anywhere group-data-[size=lg]/empty:text-2xl group-data-[size=lg]/empty:tracking-tight group-data-[size=sm]/empty:text-sm group-data-[size=sm]/empty:font-medium",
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
        "text-muted-foreground [&>a:hover]:text-primary max-w-full text-sm/relaxed text-balance wrap-anywhere group-data-[size=lg]/empty:max-w-80 group-data-[size=lg]/empty:text-base/relaxed [&>a]:underline [&>a]:underline-offset-4",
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

/** Short empty message for a list inside a panel. Keeps the caller’s list or table markup intact. */
const EmptyMessage = ({
  icon,
  illustration,
  children,
  description,
  ...props
}: {
  /** Illustration for the missing content, forwarded to EmptyMedia. */
  illustration?: React.ComponentProps<typeof EmptyMedia>["illustration"];
  /** Decorative icon identifying the missing items. */
  icon: React.ReactNode;
  /** A short message naming the missing items. */
  children: React.ReactNode;
  /** Optional explanation below the message. */
  description?: React.ReactNode;
} & Omit<React.ComponentProps<typeof Empty>, "children">) => (
  <Empty size="sm" {...props}>
    <EmptyHeader>
      <EmptyMedia variant="icon" illustration={illustration}>
        {icon}
      </EmptyMedia>
      {description ? (
        <>
          <EmptyTitle render={<p />}>{children}</EmptyTitle>
          <EmptyDescription>{description}</EmptyDescription>
        </>
      ) : (
        <EmptyDescription>{children}</EmptyDescription>
      )}
    </EmptyHeader>
  </Empty>
);

export {
  EmptyMessage,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
};
