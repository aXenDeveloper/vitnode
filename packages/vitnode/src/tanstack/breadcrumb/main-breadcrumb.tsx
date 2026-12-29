import { useMatches, useRouter } from "@tanstack/react-router";
import { cn } from "cn";

import { BreadcrumbTrailContent } from "@/views/breadcrumb/breadcrumb-trail-content";

import { useRouteNavigationPending } from "../pending/navigation-pending";
import { BreadcrumbPendingSkeleton } from "../pending/shapes";
import { useBreadcrumbTrail } from "./model";

/**
 * The site breadcrumb, built from the matched routes' `staticData.breadcrumb`.
 * Renders nothing when no route declares one, and a skeleton while a
 * navigation is pending. Rendered by the main layout, in its own container;
 * `className` replaces that spacing when a layout places it in a row, e.g.
 * beside `SiteSearch`.
 */
export const MainBreadcrumb = ({ className }: { className?: string }) => {
  const entries = useBreadcrumbTrail(useMatches());
  const isNavigating = useRouteNavigationPending(
    useRouter().options.defaultPendingMs ?? 0,
  );

  if (entries.length === 0) return null;

  return (
    <div className={cn("container mx-auto p-4", className)}>
      {isNavigating ? (
        <BreadcrumbPendingSkeleton />
      ) : (
        <BreadcrumbTrailContent entries={entries} />
      )}
    </div>
  );
};
