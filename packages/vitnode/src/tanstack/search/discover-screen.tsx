import { PageTitle } from "@/components/ui/page-title";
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
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 pt-4 pb-24 wrap-anywhere md:pt-8">
        <PageTitle
          className="mb-0 [&_h1]:text-2xl"
          desc={description}
          h1={title}
        />
        <SearchFeedContent
          queryOptions={discoverFeedQueryOptions({ locale })}
          variant="timeline"
        />
      </div>
    </RouteMessages>
  );
};
