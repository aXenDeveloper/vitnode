import type { ContentSlotContext } from "./extension-registry";

import { getVitNodeConfig } from "../../vitnode.config";
import { ContentExtensionOutlet } from "./extension-outlet";

export const ContentSlot = (props: ContentSlotContext) => {
  const registry = getVitNodeConfig().contentExtensionRegistry;
  return registry ? (
    <ContentExtensionOutlet registry={registry} {...props} />
  ) : null;
};
export const hasContentSlot = (
  type: string,
  slot: ContentSlotContext["slot"],
) => Boolean(getVitNodeConfig().contentExtensionRegistry?.(type, slot).length);
