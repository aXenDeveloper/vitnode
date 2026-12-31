import {
  createWidgetRegistry,
  getDefaultWidgetRegistry,
} from "@vitnode/core/widgets";
import { blocks as core } from "@vitnode/core/widgets/built-in";
import { ContentZone } from "@vitnode/core/widgets/zone";

import { blocks as forum } from "@/blocks";

// The host can load its entire registry in a route. Otherwise offer the core
// and forum widgets in these zones without pulling them into the root router.
const localRegistry = createWidgetRegistry([core, forum]);
export const ForumWidgetsZone = ({
  className = "flex flex-col gap-6",
  id,
}: {
  id: string;
  className?: string;
}) => (
  <ContentZone
    id={id}
    className={className}
    registry={getDefaultWidgetRegistry() ?? localRegistry}
  />
);
