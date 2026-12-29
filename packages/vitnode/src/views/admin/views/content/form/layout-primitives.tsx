import { cn } from "cn";
import React from "react";

import { PageTitle } from "@/components/ui/page-title";

import { useContentLive } from "../live/context";
import { ContentLivePresence } from "../live/presence";
import { ContentLiveStatus } from "../live/status";
import { useContentForm } from "./context";

/**
 * The page-mode heading with its back link and, during live editing, presence
 * and autosave status. Required in a page-mode layout; renders nothing in a
 * dialog.
 */
export const ContentFormHeader = ({
  children,
  className,
}: {
  children?: React.ReactNode;
  className?: string;
}) => {
  const { header, markHeaderRendered } = useContentForm();
  const live = useContentLive();

  markHeaderRendered?.();

  if (!header) return null;

  return (
    <PageTitle
      back={header.back}
      className={className}
      desc={
        live ? (
          <div className="flex flex-col gap-1">
            {header.desc}
            <div className="flex flex-wrap items-center gap-3">
              <ContentLivePresence />
              <ContentLiveStatus />
            </div>
          </div>
        ) : (
          header.desc
        )
      }
      h1={header.title}
    >
      {children}
    </PageTitle>
  );
};

/**
 * A two-column grid: main content, plus a 20rem sidebar once the grid itself -
 * not the screen - is at least 56rem wide. Narrower, the sidebar goes below.
 */
export const ContentFormLayoutGrid = ({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) => (
  <div className="@container/content-form">
    <div
      className={cn(
        "grid grid-cols-1 items-start gap-6 @4xl/content-form:grid-cols-[minmax(0,1fr)_20rem]",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  </div>
);

/** The main column of {@link ContentFormLayoutGrid}. */
export const ContentFormMain = ({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) => (
  <div className={cn("flex min-w-0 flex-col gap-6", className)} {...props}>
    {children}
  </div>
);

/** The sidebar column of {@link ContentFormLayoutGrid}, sticky while it sits beside the main column. */
export const ContentFormSidebar = ({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) => (
  <div
    className={cn(
      "flex flex-col gap-4 @4xl/content-form:sticky @4xl/content-form:top-4",
      className,
    )}
    {...props}
  >
    {children}
  </div>
);

/** A titled card grouping fields in a custom layout. */
export const ContentFormSection = ({
  children,
  className,
  desc,
  title,
  ...props
}: Omit<React.ComponentProps<"section">, "title"> & {
  desc?: React.ReactNode;
  title?: React.ReactNode;
}) => (
  <section
    className={cn("bg-card rounded-lg border p-4", className)}
    {...props}
  >
    {title ? (
      <div className="mb-4 flex flex-col gap-1">
        <h2 className="text-base leading-none font-semibold">{title}</h2>
        {desc ? (
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {desc}
          </p>
        ) : null}
      </div>
    ) : null}

    <div className="flex flex-col gap-6">{children}</div>
  </section>
);
