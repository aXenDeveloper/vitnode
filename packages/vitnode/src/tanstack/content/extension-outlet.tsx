import React from "react";

import type {
  ContentExtensionRegistry,
  ContentSlotContext,
} from "./extension-registry";

export const ContentExtensionOutlet = ({
  registry,
  ...context
}: ContentSlotContext & {
  registry: ContentExtensionRegistry;
}) => (
  <>
    {registry(context.contentTypeId, context.slot).map(({ Component, key }) => (
      <React.Suspense
        fallback={null}
        key={JSON.stringify([
          key,
          context.contentTypeId,
          context.itemId,
          context.slot,
        ])}
      >
        <Component {...context} />
      </React.Suspense>
    ))}
  </>
);
