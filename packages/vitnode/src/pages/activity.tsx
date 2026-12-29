import { defineRoute } from "../tanstack/plugin-routes";
import { ActivityStreams } from "../tanstack/search/activity-streams";
import { DISCOVER_NAMESPACES } from "../tanstack/search/discover-route";
import { RouteMessages } from "../tanstack/i18n/route-messages";

export const route = defineRoute({
  load: ({ t }) => ({ title: t("core.search.streams.title") }),
  head: ({ loaderData }) => ({ robots: "noindex, follow", ...loaderData }),
});

export default function ActivityPage() {
  return (
    <RouteMessages namespaces={DISCOVER_NAMESPACES}>
      <ActivityStreams />
    </RouteMessages>
  );
}
