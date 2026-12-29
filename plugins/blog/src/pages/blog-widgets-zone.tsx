import {
  createWidgetRegistry,
  getDefaultWidgetRegistry,
} from "@vitnode/core/widgets";
import { blocks as core } from "@vitnode/core/widgets/built-in";
import { ContentZone } from "@vitnode/core/widgets/zone";

import { blocks as blog } from "@/widgets";

const localRegistry = createWidgetRegistry([core, blog]);

/** Use the host's full registry when available and keep standalone blogs editable. */
export const BlogWidgetsZone = ({
  className = "flex flex-col gap-6",
  id,
}: {
  className?: string;
  id: string;
}) => (
  <ContentZone
    id={id}
    className={className}
    registry={getDefaultWidgetRegistry() ?? localRegistry}
  />
);
