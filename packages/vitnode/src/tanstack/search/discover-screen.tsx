import type { DiscoverRouteData } from "./discover-route";

import { RouteMessages } from "../i18n/route-messages";
import { ActivityStreams } from "./activity-streams";
import { DISCOVER_NAMESPACES } from "./discover-route";

export const DiscoverRouteContent = ({ title }: DiscoverRouteData) => (
  <RouteMessages namespaces={DISCOVER_NAMESPACES}>
    <ActivityStreams title={title} />
  </RouteMessages>
);
