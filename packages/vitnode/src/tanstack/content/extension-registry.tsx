import type { ContentId } from "@vitnode/api/content/ids";

import React from "react";

export type ContentSlotName =
  | "beforeContent"
  | "afterContent"
  | "contentHeader"
  | "contentFooter"
  | "contentActions"
  | "composer"
  | "sidebar"
  | "adminForm"
  | "moderationActions"
  | "listItem";

export interface ContentSlotContext {
  contentTypeId: string;
  itemId?: ContentId;
  slot: ContentSlotName;
  title?: string;
}

export interface ContentExtension {
  id: string;
  order?: number;
  targets: readonly string[];
  slots: Partial<
    Record<ContentSlotName, React.ComponentType<ContentSlotContext>>
  >;
}

export const defineContentExtension = <const T extends ContentExtension>(
  extension: T,
): T => {
  if (
    !extension.id.trim() ||
    !extension.targets.length ||
    extension.targets.some(target => !target.trim()) ||
    !Object.keys(extension.slots).length ||
    !Number.isFinite(extension.order ?? 0)
  ) {
    throw new Error(
      "A content extension needs an id, targets, slots and a finite order.",
    );
  }
  return extension;
};

interface Source {
  contentExtensions?: readonly ContentExtension[];
  pluginId: string;
}

export const buildContentExtensions = (sources: readonly Source[]) => {
  const keys = new Set<string>();
  const entries = sources
    .flatMap(({ contentExtensions = [], pluginId }) =>
      contentExtensions.map(extension => {
        defineContentExtension(extension);
        const key = JSON.stringify([pluginId, extension.id]);
        if (keys.has(key))
          throw new Error("Duplicate content extension " + key);
        keys.add(key);
        return { extension, key };
      }),
    )
    .sort((a, b) => (a.extension.order ?? 0) - (b.extension.order ?? 0));

  const index = new Map<string, typeof entries>();
  for (const entry of entries) {
    for (const target of new Set(entry.extension.targets)) {
      const bucket = index.get(target) ?? [];
      bucket.push(entry);
      index.set(target, bucket);
    }
  }
  return (type: string, slot: ContentSlotName) =>
    (index.get(type) ?? []).flatMap(({ extension, key }) => {
      const Component = extension.slots[slot];
      return Component ? [{ Component, key }] : [];
    });
};

export type ContentExtensionRegistry = ReturnType<
  typeof buildContentExtensions
>;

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
