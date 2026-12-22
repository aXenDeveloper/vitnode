import { Skeleton } from '@vitnode/core/components/ui/skeleton'
import { cn } from 'cn'

const DocsHeadingPendingSkeleton = () => (
  <div aria-hidden="true" className="@container">
    <div className="flex items-center gap-10 border-b pt-2 pb-10">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-xl @xl:hidden" />
          <Skeleton className="h-4 w-40" />
        </div>
        <Skeleton className="h-9 w-3/5 max-w-sm @xl:h-10" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-4/5" />
        </div>
        <div className="flex items-center gap-2 pt-1">
          <Skeleton className="h-8 w-36 rounded-md" />
          <Skeleton className="h-8 w-20 rounded-md" />
        </div>
      </div>
      <Skeleton className="hidden size-40 shrink-0 rounded-4xl @xl:block" />
    </div>
  </div>
)

const DocsProsePendingSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-8">
    <div className="flex flex-col gap-3">
      <Skeleton className="h-3.5 w-full" />
      <Skeleton className="h-3.5 w-11/12" />
      <Skeleton className="h-3.5 w-4/5" />
    </div>

    <Skeleton className="h-40 w-full rounded-xl" />

    <div className="flex flex-col gap-3">
      <Skeleton className="h-5 w-2/5" />
      <Skeleton className="h-3.5 w-full" />
      <Skeleton className="h-3.5 w-10/12" />
    </div>

    <div className="flex flex-col gap-3">
      <Skeleton className="h-5 w-1/3" />
      <Skeleton className="h-3.5 w-full" />
      <Skeleton className="h-3.5 w-9/12" />
      <Skeleton className="h-3.5 w-2/3 max-sm:hidden" />
    </div>
  </div>
)

const DocsPendingStatus = () => (
  <span className="sr-only" role="status">
    Loading documentation
  </span>
)

const DOCS_PAGE_FRAME =
  'mx-auto flex w-full max-w-225 flex-col gap-4 px-4 py-6 md:px-6 md:pt-8 xl:px-8 xl:pt-14'

export const DocsPagePendingSkeleton = () => (
  <div aria-busy="true" className={DOCS_PAGE_FRAME} data-slot="route-pending">
    <DocsPendingStatus />
    <DocsHeadingPendingSkeleton />
    <DocsProsePendingSkeleton />
  </div>
)

const SIDEBAR_LINK_WIDTHS = ['w-4/5', 'w-3/5', 'w-2/3', 'w-1/2']

const DocsSidebarGroupPendingSkeleton = ({ links }: { links: number }) => (
  <div className="flex flex-col gap-3">
    <Skeleton className="h-3 w-24" />

    {SIDEBAR_LINK_WIDTHS.slice(0, links).map((width) => (
      <Skeleton className={cn('h-3.5', width)} key={width} />
    ))}
  </div>
)

export const DocsShellPendingSkeleton = () => (
  <div
    aria-busy="true"
    className="flex min-h-dvh flex-col"
    data-slot="route-pending"
  >
    <DocsPendingStatus />

    <div
      aria-hidden="true"
      className="bg-background dark:bg-card flex h-14 shrink-0 items-center gap-4 border-b px-4 md:px-3"
    >
      <Skeleton className="size-8 rounded-md max-md:hidden" />
      <Skeleton className="h-7 w-30" />
      <Skeleton className="h-4 w-60 max-md:hidden" />

      <div className="ms-auto flex items-center gap-3">
        <Skeleton className="size-8 rounded-md md:h-9 md:w-48" />
        <Skeleton className="size-8 rounded-md" />
      </div>
    </div>

    <div className="bg-background dark:bg-card flex flex-1 flex-col md:flex-row">
      <div
        aria-hidden="true"
        className="flex h-14 shrink-0 items-center gap-4 px-4 md:hidden"
      >
        <Skeleton className="h-5 w-36" />
        <Skeleton className="ms-auto size-8 rounded-md" />
      </div>

      <aside
        aria-hidden="true"
        className="flex w-67 shrink-0 flex-col gap-6 p-4 max-md:hidden"
      >
        <Skeleton className="h-10 w-full rounded-lg" />

        <DocsSidebarGroupPendingSkeleton links={4} />
        <DocsSidebarGroupPendingSkeleton links={3} />
        <DocsSidebarGroupPendingSkeleton links={2} />
      </aside>

      <div className="bg-background flex flex-1 xl:my-2 xl:me-2 xl:rounded-2xl xl:border xl:shadow-sm">
        <div className={DOCS_PAGE_FRAME}>
          <DocsHeadingPendingSkeleton />
          <DocsProsePendingSkeleton />
        </div>
      </div>
    </div>
  </div>
)
