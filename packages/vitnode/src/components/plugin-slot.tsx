import type { QueryClient } from "@tanstack/react-query";

import { CatchBoundary } from "@tanstack/react-router";
import React from "react";

import type { BuildPluginReturn } from "@/lib/plugin";
import type { PluginSlotDefinition } from "@/lib/plugin-slots";

import { GLOBAL_NAMESPACE, intlQueryOptions } from "@/tanstack/i18n/query";
import { RouteMessages } from "@/tanstack/i18n/route-messages";
import { getVitNodeConfig } from "@/vitnode.config";

const lazyComponents = new WeakMap<object, unknown>();

/** One `React.lazy` per definition, so a chunk loads once and only when it renders. */
const lazySlot = <Props extends object>(
  definition: PluginSlotDefinition<Props>,
): React.ComponentType<Props> => {
  const cached = lazyComponents.get(definition);
  if (cached) return cached as React.ComponentType<Props>;
  const Component = React.lazy(definition.load);
  lazyComponents.set(definition, Component);

  return Component;
};

/** The namespaces a slot renders with. */
const slotNamespaces = (definition: { messages?: string[] }) => [
  GLOBAL_NAMESPACE,
  ...(definition.messages ?? []),
];

/**
 * A plugin component with its own messages, behind Suspense. A component that
 * throws renders nothing instead of taking the page down with it.
 */
export const PluginSlot = <Props extends object>({
  definition,
  fallback,
  props,
  resetKey,
}: {
  definition: PluginSlotDefinition<Props>;
  /** Shown while it loads. Defaults to the definition's `pending`. */
  fallback?: React.ReactNode;
  props: Props;
  /** A new value lets a component that threw try again. */
  resetKey: number | string;
}) => {
  const Pending = definition.pending;

  return (
    <CatchBoundary errorComponent={() => null} getResetKey={() => resetKey}>
      <React.Suspense fallback={fallback ?? (Pending ? <Pending /> : null)}>
        <RouteMessages namespaces={slotNamespaces(definition)}>
          {/* The definition's one cached component, so it keeps its state. */}
          {React.createElement(lazySlot(definition), props)}
        </RouteMessages>
      </React.Suspense>
    </CatchBoundary>
  );
};

/** Every plugin's definitions for one place, in `buildConfig({ plugins })` order. */
export const pluginSlots = <Definition extends { id: string }>(
  pick: (plugin: BuildPluginReturn) => readonly Definition[] | undefined,
): { definition: Definition; key: string }[] =>
  getVitNodeConfig().plugins.flatMap(plugin =>
    (pick(plugin) ?? []).map(definition => ({
      definition,
      key: `${plugin.pluginId}:${definition.id}`,
    })),
  );

/**
 * Loads slots' chunks and messages from a route loader, so they are in the
 * first HTML instead of streaming in behind their placeholders. Never rejects:
 * a slot that failed loads again when it renders.
 */
export const warmPluginSlots = async <Props extends object>({
  definitions,
  locale,
  queryClient,
}: {
  definitions: readonly PluginSlotDefinition<Props>[];
  locale: string;
  queryClient: QueryClient;
}): Promise<void> => {
  await Promise.all(
    definitions.flatMap(definition => [
      definition.load().catch(() => undefined),
      ...(definition.messages?.length
        ? [
            queryClient
              .query({
                ...intlQueryOptions({
                  locale,
                  namespaces: slotNamespaces(definition),
                }),
                staleTime: "static",
              })
              .catch(() => undefined),
          ]
        : []),
    ]),
  );
};
