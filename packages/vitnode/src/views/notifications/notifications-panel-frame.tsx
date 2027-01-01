import { cn } from "cn";

import type { NavItemPanelProps } from "@/lib/nav-items";

import { Skeleton } from "@/components/ui/skeleton";

type Surface = NavItemPanelProps["surface"];

export const notificationsPanelClassName = (surface: Surface) =>
  cn(
    "bg-muted flex min-h-0 flex-col gap-1 p-1",
    surface === "drawer" &&
      "flex-1 px-2 pb-[max(env(safe-area-inset-bottom),0.5rem)]",
  );

export const notificationsFeedFrameClassName = (surface: Surface) =>
  cn(
    "bg-popover ring-border relative overflow-hidden rounded-lg shadow-xs ring-1",
    surface === "drawer" ? "h-[60dvh]" : "h-112 max-h-[60dvh]",
  );

/** As tall as the panel, so nothing moves when its code arrives. */
export const NotificationsPanelPending = ({
  surface,
}: Pick<NavItemPanelProps, "surface">) => (
  <div className={notificationsPanelClassName(surface)}>
    <div className="flex h-8.5 items-center ps-3.5 pe-1 pt-0.5">
      <Skeleton className="h-5 w-28" />
    </div>
    <div className="flex h-9 items-center gap-2 px-3 pointer-coarse:h-11">
      <Skeleton className="h-6 flex-1" />
      <Skeleton className="h-6 flex-1" />
      <Skeleton className="h-6 flex-1" />
    </div>
    <div className={notificationsFeedFrameClassName(surface)}>
      <div className="flex flex-col gap-3 p-3">
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </div>
    </div>
    <div className="h-8.5" />
  </div>
);
