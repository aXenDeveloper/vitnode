import { SearchFeedContent } from "@/views/search/search-feed-content";

import type { DiscoverRouteData } from "./discover-route";

import { useLocale } from "../i18n/locale";
import { RouteMessages } from "../i18n/route-messages";
import { discoverFeedQueryOptions } from "./discover";
import { DISCOVER_NAMESPACES } from "./discover-route";

export const DiscoverRouteContent = ({
  description,
  title,
}: DiscoverRouteData) => {
  const locale = useLocale();

  return (
    <RouteMessages namespaces={DISCOVER_NAMESPACES}>
      <div className="mx-auto flex max-w-4xl flex-col gap-1 px-4 pt-3 pb-24 wrap-anywhere sm:gap-7 sm:pt-8">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
            {title}
          </h1>
          <p className="text-muted-foreground hidden text-sm leading-relaxed sm:block">
            {description}
          </p>
        </header>
        <SearchFeedContent
          queryOptions={discoverFeedQueryOptions({ locale })}
          variant="timeline"
        />
      </div>
    </RouteMessages>
  );
};
