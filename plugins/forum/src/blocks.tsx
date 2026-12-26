import { MedalIcon, TrophyIcon } from "@phosphor-icons/react/ssr";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";
import { defineWidget } from "@vitnode/core/widgets";
import { lazy, Suspense } from "react";

import type { Metric } from "./leaderboards";

import { isForumFeedTopWindow } from "./feed-sorts";
import { authors, solvers } from "./leaderboard-widgets";
import { manifest } from "./manifest.gen";

const Ranking = lazy(async () => import("./pages/leaderboard-list"));
const compact = (metric: Metric, period: unknown, limit: unknown) => (
  <Suspense fallback={<Skeleton className="h-52 rounded-xl" />}>
    <RouteMessages namespaces={["@vitnode/forum.leaderboards"]}>
      <Ranking
        metric={metric}
        period={isForumFeedTopWindow(period) ? period : "week"}
        limit={limit === "3" ? 3 : limit === "10" ? 10 : 5}
      />
    </RouteMessages>
  </Suspense>
);

/** Forum rankings. The same period and viewer scope as the full page. */
export const blocks = {
  pluginId: manifest.id,
  blocks: [
    defineWidget({
      ...solvers,
      icon: TrophyIcon,
      component: ({ data }) => compact("solutions", data.period, data.limit),
    }),
    defineWidget({
      ...authors,
      icon: MedalIcon,
      component: ({ data }) => compact("points", data.period, data.limit),
    }),
  ],
};
