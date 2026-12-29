import type { WidgetData } from "@vitnode/api/blocks";

import { CardsIcon, NewspaperIcon, StarIcon } from "@phosphor-icons/react/ssr";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";
import { defineWidget } from "@vitnode/core/widgets";
import { lazy, Suspense } from "react";

import { manifest } from "./manifest.gen";
import {
  articleCarousel,
  featuredArticles,
  latestArticles,
} from "./widget-schemas";

const Articles = lazy(async () => import("./pages/article-widget"));

const render = (
  kind: "latest" | "featured" | "carousel",
  data: WidgetData<typeof latestArticles.fields>,
) => (
  <Suspense fallback={<Skeleton className="h-52 rounded-xl" />}>
    <RouteMessages namespaces={["@vitnode/blog.widgets"]}>
      <Articles kind={kind} settings={data} />
    </RouteMessages>
  </Suspense>
);

/** Discovered by the host's generated widget registry. */
export const blocks = {
  pluginId: manifest.id,
  blocks: [
    defineWidget({
      ...latestArticles,
      icon: NewspaperIcon,
      component: ({ data }) => render("latest", data),
    }),
    defineWidget({
      ...featuredArticles,
      icon: StarIcon,
      component: ({ data }) => render("featured", data),
    }),
    defineWidget({
      ...articleCarousel,
      icon: CardsIcon,
      component: ({ data }) => render("carousel", data),
    }),
  ],
};
