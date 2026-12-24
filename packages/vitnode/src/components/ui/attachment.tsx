import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";

const attachmentVariants = cva(
  "group/attachment relative flex w-fit max-w-full min-w-0 shrink-0 flex-wrap rounded-xl border bg-card text-card-foreground transition-colors duration-150 ease-fluid motion-reduce:transition-none outline-ring outline-offset-2 has-[[data-slot=attachment-trigger]:focus-visible]:outline-2 has-[>a,>button]:hover:bg-muted/50 data-[state=error]:border-destructive/30 data-[state=idle]:border-dashed",
  {
    variants: {
      size: {
        default:
          "gap-2 text-sm has-data-[slot=attachment-content]:px-2.5 has-data-[slot=attachment-content]:py-2 has-data-[slot=attachment-media]:p-2",
        sm: "gap-2 text-xs has-data-[slot=attachment-content]:px-2 has-data-[slot=attachment-content]:py-1.5 has-data-[slot=attachment-media]:p-1.5",
        xs: "gap-1.5 rounded-lg text-xs has-data-[slot=attachment-content]:px-1.5 has-data-[slot=attachment-content]:py-1 has-data-[slot=attachment-media]:p-1",
      },
      orientation: {
        horizontal: "min-w-[min(100%,10rem)] items-center",
        vertical: "w-24 flex-col has-data-[slot=attachment-content]:w-30",
      },
    },
  },
);

/**
 * A card for one attached file. `state` (default `"done"`) styles it - dashed
 * while `idle`, red on `error`; `size` is `"default"`, `"sm"` or `"xs"`
 * (default `"default"`); `orientation` is `"horizontal"` (default) or
 * `"vertical"`.
 */
function Attachment({
  className,
  state = "done",
  size = "default",
  orientation = "horizontal",
  ...props
}: React.ComponentProps<"div"> &
  VariantProps<typeof attachmentVariants> & {
    state?: "done" | "error" | "idle" | "processing" | "uploading";
  }) {
  return (
    <div
      className={cn(attachmentVariants({ size, orientation }), className)}
      data-orientation={orientation}
      data-size={size}
      data-slot="attachment"
      data-state={state}
      {...props}
    />
  );
}

const attachmentMediaVariants = cva(
  "relative flex aspect-square w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-foreground group-data-[orientation=vertical]/attachment:w-full group-data-[size=sm]/attachment:w-8 group-data-[size=xs]/attachment:w-7 group-data-[size=xs]/attachment:rounded-md group-data-[state=error]/attachment:bg-destructive-soft group-data-[state=error]/attachment:text-destructive group-data-[orientation=vertical]/attachment:*:data-[slot=spinner]:size-6! [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 group-data-[orientation=vertical]/attachment:[&_svg:not([class*='size-'])]:size-6 group-data-[size=xs]/attachment:[&_svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      variant: {
        icon: "",
        image:
          "opacity-60 group-data-[state=done]/attachment:opacity-100 group-data-[state=idle]/attachment:opacity-100 *:[img]:aspect-square *:[img]:w-full *:[img]:object-cover",
      },
    },
    defaultVariants: {
      variant: "icon",
    },
  },
);

/**
 * The file's icon or thumbnail. `variant` is `"icon"` (default) or `"image"`,
 * which dims the image until the upload is done.
 */
function AttachmentMedia({
  className,
  variant = "icon",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof attachmentMediaVariants>) {
  return (
    <div
      className={cn(attachmentMediaVariants({ variant }), className)}
      data-slot="attachment-media"
      data-variant={variant}
      {...props}
    />
  );
}

/** Holds the title and description. */
function AttachmentContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "max-w-full min-w-0 flex-1 leading-tight group-data-[orientation=vertical]/attachment:px-1",
        className,
      )}
      data-slot="attachment-content"
      {...props}
    />
  );
}

const FILE_EXTENSION_MAX_LENGTH = 10;

const splitFileName = (name: string): [string, string] => {
  const dot = name.lastIndexOf(".");
  const extensionLength = name.length - dot;

  if (dot <= 0 || extensionLength > FILE_EXTENSION_MAX_LENGTH) {
    return [name, ""];
  }

  return [name.slice(0, dot), name.slice(dot)];
};

const extensionColor = (extension: string) => {
  switch (extension) {
    case "CSV":
    case "ODS":
    case "XLS":
    case "XLSX":
      return "bg-success-soft text-success";
    case "MOV":
    case "MP3":
    case "MP4":
    case "ZIP":
      return "bg-warn-soft text-warn";
    case "PDF":
      return "bg-destructive-soft text-destructive";
    default:
      return "bg-primary/10 text-primary";
  }
};

/** A decorative folded sheet with a short extension badge. Pair it with a visible file name. */
const AttachmentFileIcon = ({
  name,
  className,
}: {
  className?: string;
  name: string;
}) => {
  const extension = splitFileName(name)[1].slice(1).toUpperCase();
  const badge = /^[A-Z0-9]{1,4}$/.test(extension) ? extension : "";

  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-grid h-9 max-h-full w-7 shrink-0 place-items-center",
        className,
      )}
      data-slot="attachment-file-icon"
    >
      <svg
        className="fill-muted stroke-foreground/15 col-start-1 row-start-1 size-full"
        viewBox="0 0 28 34"
      >
        <path d="M4.5.5H18L27.5 10v19.5a4 4 0 0 1-4 4h-19a4 4 0 0 1-4-4v-25a4 4 0 0 1 4-4Z" />
        <path className="fill-foreground/5" d="M18 .5V6a4 4 0 0 0 4 4h5.5" />
        {!badge && <path d="M6 17h16M6 21h16M6 25h10" />}
      </svg>
      {badge && (
        <span
          className={cn(
            "col-start-1 row-start-1 translate-y-1.5 rounded-xs px-0.5 text-[0.4375rem] leading-2.5 font-bold tracking-tight",
            extensionColor(badge),
          )}
        >
          {badge}
        </span>
      )}
    </span>
  );
};

/**
 * The file name. A string keeps its extension visible while the name truncates,
 * and the full name becomes the `title` tooltip.
 */
function AttachmentTitle({
  children,
  className,
  ...props
}: React.ComponentProps<"span">) {
  const [stem, extension] =
    typeof children === "string" ? splitFileName(children) : [children, ""];

  return (
    <span
      className={cn(
        "group-data-[state=processing]/attachment:shimmer group-data-[state=uploading]/attachment:shimmer motion-reduce:shimmer-none flex max-w-full min-w-0 font-medium",
        className,
      )}
      data-slot="attachment-title"
      title={typeof children === "string" ? children : undefined}
      {...props}
    >
      <span className="min-w-0 truncate">{stem}</span>
      {extension !== "" && <span className="shrink-0">{extension}</span>}
    </span>
  );
}

/** Secondary text, such as the file size or upload progress. */
function AttachmentDescription({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "text-muted-foreground group-data-[state=error]/attachment:text-destructive/80 mt-0.5 block min-w-0 truncate text-xs",
        "max-w-full",
        className,
      )}
      data-slot="attachment-description"
      {...props}
    />
  );
}

/** Holds the attachment's action buttons. */
function AttachmentActions({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "relative z-20 flex shrink-0 items-center group-data-[orientation=vertical]/attachment:absolute group-data-[orientation=vertical]/attachment:end-3 group-data-[orientation=vertical]/attachment:top-3 group-data-[orientation=vertical]/attachment:gap-1",
        className,
      )}
      data-slot="attachment-actions"
      {...props}
    />
  );
}

/**
 * A small ghost icon {@link Button} for one action (size `"icon-xs"` by
 * default). Requires an `aria-label` naming the action, such as "Remove photo.jpg".
 */
function AttachmentAction({
  className,
  variant,
  size = "icon-xs",
  ...props
}: React.ComponentProps<typeof Button> & { "aria-label": string }) {
  const button = (
    <Button
      className={cn("pointer-coarse:size-10", className)}
      data-slot="attachment-action"
      size={size}
      variant={variant ?? "ghost"}
      {...props}
    />
  );

  return props.disabledTooltip ? (
    button
  ) : (
    <TooltipWithContent text={props["aria-label"]}>{button}</TooltipWithContent>
  );
}

/**
 * An invisible button over the whole card that makes it clickable
 * (`type="button"` unless you `render` something else).
 */
function AttachmentTrigger({
  className,
  render,
  type,
  ...props
}: useRender.ComponentProps<"button">) {
  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(
      {
        type: render ? type : (type ?? "button"),
        className: cn("absolute inset-0 z-10 outline-none", className),
      },
      props,
    ),
    render,
    state: {
      slot: "attachment-trigger",
    },
  });
}

/** A horizontally scrolling, snapping row of attachments. */
function AttachmentGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "scroll-fade-x no-scrollbar flex min-w-0 snap-x snap-mandatory scroll-px-1 gap-3 overflow-x-auto overscroll-x-contain py-1 *:data-[slot=attachment]:flex-none *:data-[slot=attachment]:snap-start",
        className,
      )}
      data-slot="attachment-group"
      {...props}
    />
  );
}

export {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentFileIcon,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
};
