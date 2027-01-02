import {
  ArrowClockwiseIcon,
  ArrowRightIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { QueryErrorResetBoundary } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";

import { GLOBAL_NAMESPACE } from "../i18n/query";
import { RouteMessages } from "../i18n/route-messages";
import { HrefLink } from "../link/href-link";

const PageBlockError = ({ onRetry }: { onRetry: () => void }) => {
  const t = useTranslations("core.global");

  return (
    <Empty className="border" role="alert" size="sm">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <WarningCircleIcon aria-hidden weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t("page_block_error.title")}</EmptyTitle>
        <EmptyDescription>{t("page_block_error.desc")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={onRetry} size="sm" variant="outline">
          <ArrowClockwiseIcon aria-hidden />
          {t("errors.try_again")}
        </Button>
      </EmptyContent>
    </Empty>
  );
};

/** Keeps a failed block to itself: the rest of the page stays as it is. */
class PageBlockBoundary extends React.Component<
  { children: React.ReactNode; onReset: () => void },
  { failed: boolean }
> {
  static getDerivedStateFromError() {
    return { failed: true };
  }

  private readonly retry = () => {
    this.props.onReset();
    this.setState({ failed: false });
  };

  override render(): React.ReactNode {
    return this.state.failed ? (
      <PageBlockError onRetry={this.retry} />
    ) : (
      this.props.children
    );
  }

  override state = { failed: false };
}

/** Props of {@link PageBlock}. */
export interface PageBlockProps {
  /** Reads its data with `useSuspenseQuery`. */
  children: React.ReactNode;
  className?: string;
  /** Shown until the data is there. Give it the height of the loaded block. */
  fallback: React.ReactNode;
  /** Message namespaces the block translates with, next to `core.global`. */
  namespaces?: readonly string[];
}

/**
 * A part of a page that brings its own data and texts, so a page can render it
 * without a loader: the server sends it in the first HTML, a client navigation
 * loads it before it shows, and when it fails only this part offers a retry.
 *
 * @example
 * ```tsx
 * import { PageBlock, PageBlockHeader } from "@vitnode/core/tanstack/page-block";
 *
 * export const LatestEvents = () => (
 *   <PageBlock
 *     fallback={<EventsSkeleton />}
 *     namespaces={["@acme/events.blocks"]}
 *   >
 *     <Events />
 *   </PageBlock>
 * );
 * ```
 */
export const PageBlock = ({
  children,
  className,
  fallback,
  namespaces = [],
}: PageBlockProps) => (
  <section
    className={cn("@container/block flex min-w-0 flex-col gap-4", className)}
    data-slot="page-block"
  >
    <React.Suspense fallback={fallback}>
      <RouteMessages inherit namespaces={[GLOBAL_NAMESPACE, ...namespaces]}>
        <QueryErrorResetBoundary>
          {({ reset }) => (
            <PageBlockBoundary onReset={reset}>{children}</PageBlockBoundary>
          )}
        </QueryErrorResetBoundary>
      </RouteMessages>
    </React.Suspense>
  </section>
);

/** Props of {@link PageBlockHeader}. */
export interface PageBlockHeaderProps {
  /** Where the link beside the title goes. */
  href?: string;
  /** The text of that link, e.g. "All topics". */
  linkLabel?: React.ReactNode;
  /** `null` renders no header at all. */
  title: React.ReactNode;
}

/** A block's heading (`h2`), with a link to the full page beside it. */
export const PageBlockHeader = ({
  href,
  linkLabel,
  title,
}: PageBlockHeaderProps) =>
  title === null ? null : (
    <div className="flex min-h-8 min-w-0 items-center justify-between gap-4">
      <h2 className="text-foreground min-w-0 text-xl font-semibold tracking-tight text-balance">
        {title}
      </h2>
      {href === undefined ? null : (
        <HrefLink
          className="text-muted-foreground hover:text-foreground relative flex shrink-0 items-center gap-1.5 text-sm font-medium underline-offset-4 transition-colors duration-150 hover:underline pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3"
          href={href}
        >
          {linkLabel}
          <ArrowRightIcon aria-hidden className="size-4 rtl:rotate-180" />
        </HrefLink>
      )}
    </div>
  );

/** Props of {@link PageBlockSkeleton}. */
export interface PageBlockSkeletonProps {
  /** The placeholder of the block's content. */
  children: React.ReactNode;
  /** `false` when the block renders without its title. */
  hasHeader?: boolean;
}

/** The loading state of a block: its header's shape over your own rows. */
export const PageBlockSkeleton = ({
  children,
  hasHeader = true,
}: PageBlockSkeletonProps) => (
  <div aria-busy="true" aria-hidden="true" className="flex flex-col gap-4">
    {hasHeader ? (
      <div className="flex min-h-8 items-center justify-between gap-4">
        <Skeleton className="h-6 w-36" />
        <Skeleton className="h-4 w-20" />
      </div>
    ) : null}
    {children}
  </div>
);
