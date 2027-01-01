import { cn } from "cn";
import { useTranslations } from "use-intl";

import {
  dialogFooterFrameClassName,
  modalActionsClassName,
} from "@/components/ui/modal-scrim";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileBackLink } from "@/views/profile/profile-back-link";
import { SearchTimelineSkeleton } from "@/views/search/search-timeline-skeleton";

import type { RoutePendingSkeletonProps } from "./route-pending-skeleton";

import {
  PendingFrame,
  PendingHeading,
  pendingRowKeys,
} from "./route-pending-skeleton";

/** Placeholder for a narrow list of posts or topics. Draws 3 rows by default. */
export const FeedPendingSkeleton = ({
  className,
  label,
  rows = 3,
  withDescription = true,
}: RoutePendingSkeletonProps) => (
  <PendingFrame
    className={cn("container mx-auto max-w-3xl", className)}
    label={label}
  >
    <PendingHeading withDescription={withDescription} />

    <div aria-hidden="true" className="flex flex-col gap-4">
      {pendingRowKeys(rows).map(key => (
        <div className="flex flex-col gap-4 rounded-lg border p-4" key={key}>
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 shrink-0 rounded-full" />

            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-3 w-1/4" />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-11/12" />
            <Skeleton className="hidden h-3 w-2/3 sm:block" />
          </div>
        </div>
      ))}
    </div>
  </PendingFrame>
);

export const DiscoverPendingSkeleton = ({
  className,
  label,
}: Pick<RoutePendingSkeletonProps, "className" | "label">) => (
  <PendingFrame
    className={cn("container mx-auto max-w-4xl", className)}
    label={label}
  >
    <PendingHeading />
    <SearchTimelineSkeleton />
  </PendingFrame>
);

const SEARCH_FILTER_GROUPS = [
  { id: "content", rows: 4 },
  { id: "date", rows: 6 },
] as const;

export const SearchPendingSkeleton = ({
  className,
  label,
}: Pick<RoutePendingSkeletonProps, "className" | "label">) => (
  <PendingFrame
    className={cn("container mx-auto max-w-6xl", className)}
    label={label}
  >
    <PendingHeading />
    <div
      aria-hidden="true"
      className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]"
    >
      <div className="bg-card text-card-foreground flex flex-col gap-6 rounded-xl p-3 max-lg:hidden">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-10 w-full" />
        {SEARCH_FILTER_GROUPS.map(group => (
          <div className="flex flex-col gap-3 px-2" key={group.id}>
            <Skeleton className="h-4 w-24" />
            {pendingRowKeys(group.rows).map(key => (
              <div className="flex items-center gap-2.5" key={key}>
                <Skeleton className="size-4 shrink-0 rounded" />
                <Skeleton className="h-3.5 w-28" />
              </div>
            ))}
          </div>
        ))}
        <div className="flex flex-col gap-3 px-2">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex gap-2">
          <Skeleton className="h-11 flex-1" />
          <Skeleton className="size-11 lg:hidden" />
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="ms-auto h-8 w-32 rounded-md" />
        </div>
        <SearchTimelineSkeleton />
      </div>
    </div>
  </PendingFrame>
);

/** Placeholder for a data table. Draws 6 rows by default. */
export const TablePendingSkeleton = ({
  className,
  label,
  rows = 6,
  withDescription = true,
}: RoutePendingSkeletonProps) => (
  <PendingFrame className={className} label={label}>
    <PendingHeading withDescription={withDescription} />

    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Skeleton className="h-10 w-full max-w-xs" />
        <Skeleton className="h-10 w-24" />
        <Skeleton className="ml-auto h-10 w-32" />
      </div>

      <div className="flex flex-col overflow-hidden rounded-lg border">
        <div className="bg-muted/50 flex items-center gap-4 border-b p-4">
          <Skeleton className="h-3 w-1/4" />
          <Skeleton className="hidden h-3 w-1/6 sm:block" />
          <Skeleton className="hidden h-3 w-1/6 md:block" />
          <Skeleton className="ml-auto h-3 w-12" />
        </div>

        {pendingRowKeys(rows).map(key => (
          <div
            className="flex items-center gap-4 border-b p-4 last:border-b-0"
            key={key}
          >
            <Skeleton className="size-8 shrink-0 rounded-full" />
            <Skeleton className="h-3 w-1/4" />
            <Skeleton className="hidden h-3 w-1/6 sm:block" />
            <Skeleton className="hidden h-3 w-1/6 md:block" />
            <Skeleton className="ml-auto h-8 w-8" />
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-9 w-40" />
      </div>
    </div>
  </PendingFrame>
);

/**
 * Placeholder for a lazily loaded form inside a dialog or sheet - the fields
 * and the footer's buttons, without the heading and card of
 * `FormPendingSkeleton`, which the dialog or sheet already draws. Use it as
 * the form's `Suspense` fallback. Draws 3 fields by default.
 *
 * @example
 * ```tsx
 * import { FormFieldsPendingSkeleton } from "@vitnode/core/tanstack/pending";
 *
 * <React.Suspense fallback={<FormFieldsPendingSkeleton footer="sheet" />}>
 *   <LazySettingsForm />
 * </React.Suspense>
 * ```
 */
export const FormFieldsPendingSkeleton = ({
  className,
  footer = "dialog",
  label,
  rows = 3,
  withTabs = false,
}: Pick<RoutePendingSkeletonProps, "className" | "label" | "rows"> & {
  /**
   * The form's footer: `"dialog"` for `DialogFooter` (a band along the
   * dialog's bottom edge), `"sheet"` for `AutoFormSheetFooter` (a bar pinned
   * to the bottom of the sheet) or `"plain"` for buttons without either, as
   * in a card. Defaults to `"dialog"`.
   */
  footer?: "dialog" | "plain" | "sheet";
  /** Draws a tab bar above the fields, for an `AutoForm` with `tabs`. Defaults to `false`. */
  withTabs?: boolean;
}) => {
  const t = useTranslations("core.global");
  const isSheet = footer === "sheet";

  return (
    <PendingFrame
      className={cn("p-0", isSheet && "min-h-0 flex-1 gap-0", className)}
      label={label ?? t("loading")}
    >
      <div
        aria-hidden="true"
        className={cn(
          "flex flex-col",
          isSheet ? "flex-1 gap-5 overflow-hidden p-4" : "gap-6",
        )}
      >
        {withTabs ? <Skeleton className="h-9 w-full max-w-md" /> : null}
        {pendingRowKeys(rows).map(key => (
          <div className="flex flex-col gap-2" key={key}>
            <div className="flex h-5 items-center">
              <Skeleton className="h-4 w-24" />
            </div>
            <Skeleton className="h-10 w-full" />
          </div>
        ))}
      </div>

      {isSheet ? (
        <div
          aria-hidden="true"
          className="flex items-center justify-end gap-2 border-t p-4"
        >
          <Skeleton className="h-10 w-20" />
          <Skeleton className="h-10 w-24" />
        </div>
      ) : (
        <div
          aria-hidden="true"
          className={cn(
            footer === "dialog" && dialogFooterFrameClassName,
            modalActionsClassName,
          )}
          data-slot={footer === "dialog" ? "dialog-footer" : undefined}
        >
          <Skeleton className="h-10 w-24" />
          <Skeleton className="h-10 w-32" />
        </div>
      )}
    </PendingFrame>
  );
};

/** Placeholder for a form in a card. Draws 4 fields by default. */
export const FormPendingSkeleton = ({
  className,
  label,
  rows = 4,
  withDescription = true,
}: RoutePendingSkeletonProps) => (
  <PendingFrame className={className} label={label}>
    <PendingHeading withDescription={withDescription} />

    <div
      aria-hidden="true"
      className="flex flex-col gap-6 rounded-lg border p-4"
    >
      {pendingRowKeys(rows).map(key => (
        <div className="flex flex-col gap-2" key={key}>
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-10 w-full" />
        </div>
      ))}

      <div className="flex items-center justify-end gap-3">
        <Skeleton className="h-10 w-24" />
        <Skeleton className="h-10 w-32" />
      </div>
    </div>
  </PendingFrame>
);

/** Placeholder for a responsive card grid. Draws 6 cards by default. */
export const CardsPendingSkeleton = ({
  className,
  label,
  rows = 6,
  withDescription = true,
}: RoutePendingSkeletonProps) => (
  <PendingFrame className={className} label={label}>
    <PendingHeading withDescription={withDescription} />

    <div
      aria-hidden="true"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      {pendingRowKeys(rows).map(key => (
        <div className="flex flex-col gap-4 rounded-lg border p-4" key={key}>
          <div className="flex items-center gap-3">
            <Skeleton className="size-9 shrink-0 rounded-md" />
            <Skeleton className="h-4 w-1/2" />
          </div>

          <div className="flex flex-col gap-2">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  </PendingFrame>
);

export const AuthPendingSkeleton = ({
  className,
  label,
  rows = 2,
}: RoutePendingSkeletonProps) => (
  <PendingFrame
    className={cn("items-center justify-center gap-0 py-16", className)}
    label={label}
  >
    <div
      aria-hidden="true"
      className="flex w-full max-w-sm flex-col gap-6 rounded-lg border p-6"
    >
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-3 w-4/5" />
      </div>

      {pendingRowKeys(rows).map(key => (
        <div className="flex flex-col gap-2" key={key}>
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-9 w-full" />
        </div>
      ))}

      <Skeleton className="h-9 w-full" />
    </div>
  </PendingFrame>
);

export const BreadcrumbPendingSkeleton = ({
  className,
  label = "Loading",
}: Pick<RoutePendingSkeletonProps, "className" | "label">) => (
  <div
    aria-busy="true"
    className={cn("flex items-center gap-2", className)}
    data-slot="breadcrumb-pending"
  >
    <span className="sr-only" role="status">
      {label}
    </span>

    <Skeleton aria-hidden="true" className="h-3 w-16" />
    <span aria-hidden="true" className="text-muted-foreground/40 text-xs">
      /
    </span>
    <Skeleton aria-hidden="true" className="h-3 w-24" />
  </div>
);

export const ProfilePendingSkeleton = ({
  className,
  label,
}: Pick<RoutePendingSkeletonProps, "className" | "label">) => (
  <PendingFrame
    className={cn(
      "container mx-auto gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[14rem_2rem_auto_1fr] lg:gap-x-8 lg:gap-y-0",
      className,
    )}
    label={label}
  >
    <div className="relative lg:col-span-2 lg:row-span-2">
      <Skeleton className="h-32 rounded-xl sm:h-48 lg:h-full" />
      <ProfileBackLink />
    </div>
    <div
      aria-hidden
      className="relative -mt-14 flex flex-col gap-3 px-1 sm:-mt-16 lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:mt-0 lg:flex-row lg:gap-5 lg:px-6"
    >
      <div className="flex items-end justify-between">
        <Skeleton className="ring-background size-20 rounded-full ring-4 sm:size-24" />
        <Skeleton className="h-10 w-40 lg:hidden" />
      </div>
      <div className="flex flex-1 flex-col gap-2 lg:pt-10">
        <Skeleton className="h-8 w-32 lg:h-10" />
        <Skeleton className="h-5 w-44" />
        <Skeleton className="h-5 w-60" />
        <Skeleton className="h-5 w-28" />
      </div>
    </div>
    <div
      aria-hidden
      className="relative flex flex-col gap-3 lg:col-start-2 lg:row-span-3 lg:row-start-2 lg:me-6"
    >
      <div className="lg:bg-card lg:rounded-xl lg:p-1">
        <div className="hidden justify-between p-2 lg:flex">
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-10 w-36" />
        </div>
        <div className="flex gap-1 py-4 max-lg:border-y lg:px-2">
          {pendingRowKeys(4).map(key => (
            <div className="flex flex-1 flex-col items-center gap-2" key={key}>
              <Skeleton className="size-6" />
              <Skeleton className="h-5 w-8" />
              <Skeleton className="h-3 w-14" />
            </div>
          ))}
        </div>
      </div>
      <Skeleton className="h-16 rounded-xl lg:h-36" />
    </div>
    <div
      aria-hidden
      className="min-w-0 lg:col-start-1 lg:row-start-4 lg:ps-6 lg:pt-6"
    >
      <SearchTimelineSkeleton />
    </div>
  </PendingFrame>
);
