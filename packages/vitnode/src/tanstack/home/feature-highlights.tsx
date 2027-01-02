import React from "react";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { appFeatures } from "@/lib/app-features";
import { PageBlock, PageBlockSkeleton } from "@/tanstack/page-block";

/** How many rows of a feature the home page shows. */
export const HIGHLIGHTS = 3;

/** A card is as wide as on the feature's own page, however many there are. */
export const highlightsGrid =
  "grid grid-cols-1 gap-4 @xl/block:grid-cols-2 @4xl/block:grid-cols-3";

const HighlightsSkeleton = () => (
  <PageBlockSkeleton>
    <div className={highlightsGrid}>
      {Array.from({ length: HIGHLIGHTS }, (_, card) => (
        <Card key={card}>
          <Skeleton className="aspect-video w-full rounded-none" />
          <div className="flex flex-col gap-2.5 p-4">
            <Skeleton className="h-6 w-3/5" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        </Card>
      ))}
    </div>
  </PageBlockSkeleton>
);

// The cards come with the forms of a feature: only for a site that has one.
const Highlights = React.lazy(async () => ({
  default: (await import("@/features/highlights")).Highlights,
}));

/**
 * The first rows of the app's own features, for the ones whose rows have
 * pages of their own (`rowPages`) that everybody may read, and what `home` of a
 * feature asks for. Loads its own data;
 * renders nothing for other features, or without any rows.
 *
 * @example
 * ```tsx
 * <FeatureHighlights />
 * ```
 */
export const FeatureHighlights = () =>
  appFeatures()
    .filter(
      ({ home, rowPages }) => home ?? (home !== null && rowPages.length > 0),
    )
    .map(feature => (
      <PageBlock
        className="empty:hidden"
        fallback={<HighlightsSkeleton />}
        key={feature.name}
        namespaces={["core.features"]}
      >
        <Highlights feature={feature} />
      </PageBlock>
    ));
