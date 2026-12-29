import type { QueryClient } from "@tanstack/react-query";

import { CatchBoundary } from "@tanstack/react-router";
import React from "react";
import { useLocale, useMessages } from "use-intl";

import type { BuildPluginReturn } from "@/lib/plugin";
import type {
  ProfileExtensionProps,
  ProfileSlotDefinition,
  ProfileTabDefinition,
} from "@/lib/profile-menu";

import { Skeleton } from "@/components/ui/skeleton";
import { navigationMessageNamespace } from "@/lib/navigation";
import { getVitNodeConfig } from "@/vitnode.config";

import { GLOBAL_NAMESPACE, intlQueryOptions } from "../i18n/query";
import { RouteMessages } from "../i18n/route-messages";
import { headerNavTranslator } from "../layout/navigation-messages";

type ProfileComponent = React.ComponentType<ProfileExtensionProps>;

interface RegisteredTab {
  Component: ProfileComponent;
  definition: ProfileTabDefinition;
  pluginId: string;
}

type SlotPlace = "header" | "sidebar" | "title";

interface RegisteredSlot {
  Component: ProfileComponent;
  definition: ProfileSlotDefinition;
  key: string;
}

const lazyComponents = new WeakMap<
  ProfileSlotDefinition | ProfileTabDefinition,
  ProfileComponent
>();

/** One `React.lazy` per definition, so a tab's chunk loads once and only when it renders. */
const lazyOf = (definition: ProfileSlotDefinition | ProfileTabDefinition) => {
  const cached = lazyComponents.get(definition);
  if (cached) return cached;
  const Component = React.lazy(definition.load);
  lazyComponents.set(definition, Component);

  return Component;
};

const registries = new WeakMap<
  readonly BuildPluginReturn[],
  {
    header: RegisteredSlot[];
    sidebar: RegisteredSlot[];
    tabs: RegisteredTab[];
    title: RegisteredSlot[];
  }
>();

/**
 * Every plugin's profile tabs and slots, in `buildConfig({ plugins })` order.
 * A tab id another plugin already took is skipped, so `?tab=` stays unambiguous.
 */
const profileExtensions = (plugins: readonly BuildPluginReturn[]) => {
  const cached = registries.get(plugins);
  if (cached) return cached;

  const taken = new Set<string>();
  const tabs: RegisteredTab[] = [];
  for (const plugin of plugins) {
    for (const definition of plugin.profile?.tabs ?? []) {
      if (taken.has(definition.id)) continue;
      taken.add(definition.id);
      tabs.push({
        Component: lazyOf(definition),
        definition,
        pluginId: plugin.pluginId,
      });
    }
  }
  const slots = (pick: SlotPlace) =>
    plugins.flatMap(plugin =>
      (plugin.profile?.[pick] ?? []).map(definition => ({
        Component: lazyOf(definition),
        definition,
        key: `${plugin.pluginId}:${definition.id}`,
      })),
    );
  const registry = {
    header: slots("header"),
    sidebar: slots("sidebar"),
    tabs,
    title: slots("title"),
  };
  registries.set(plugins, registry);

  return registry;
};

/** The plugins' tabs this viewer may see on this profile. */
export const useProfileTabs = (props: ProfileExtensionProps) =>
  profileExtensions(getVitNodeConfig().plugins).tabs.filter(
    ({ definition }) => definition.visible?.(props) ?? true,
  );

const messagesOf = (definition: { messages?: string[] }) => [
  GLOBAL_NAMESPACE,
  ...(definition.messages ?? []),
];

/**
 * A plugin component with its own messages, behind Suspense. A component that
 * throws renders nothing instead of taking the profile down with it.
 */
const PluginComponent = ({
  Component,
  definition,
  fallback,
  props,
}: {
  Component: ProfileComponent;
  definition: ProfileSlotDefinition | ProfileTabDefinition;
  fallback: React.ReactNode;
  props: ProfileExtensionProps;
}) => (
  <CatchBoundary
    errorComponent={() => null}
    getResetKey={() => `${definition.id}:${props.user.id}`}
  >
    <React.Suspense fallback={fallback}>
      <RouteMessages namespaces={messagesOf(definition)}>
        <Component {...props} />
      </RouteMessages>
    </React.Suspense>
  </CatchBoundary>
);

const TabTitleText = ({ title }: { title: string }) => {
  const locale = useLocale();
  const messages = useMessages();

  return <>{headerNavTranslator(locale, messages)(title) ?? title}</>;
};

const namespacesOfTitle = (title: string): string[] => {
  const namespace = navigationMessageNamespace(title);

  return namespace ? [namespace] : [];
};

/** A plugin tab's label, translated from its message key. */
export const ProfileTabTitle = ({ title }: { title: string }) => (
  <React.Suspense fallback={<Skeleton className="h-4 w-14" />}>
    <RouteMessages namespaces={namespacesOfTitle(title)}>
      <TabTitleText title={title} />
    </RouteMessages>
  </React.Suspense>
);

/** The open plugin tab's panel content; its chunk loads on first open. */
export const ProfileTabPanel = ({
  props,
  tab,
}: {
  props: ProfileExtensionProps;
  tab: RegisteredTab;
}) => (
  <PluginComponent
    Component={tab.Component}
    definition={tab.definition}
    fallback={
      <div aria-busy="true" className="flex flex-col gap-3">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    }
    props={props}
  />
);

/** The plugins' profile blocks for one place: the name row's end (`title`), above the timeline (`header`) or the profile card's end (`sidebar`). */
export const ProfileSlots = ({
  pick,
  props,
}: {
  pick: SlotPlace;
  props: ProfileExtensionProps;
}) => {
  const slots = profileExtensions(getVitNodeConfig().plugins)[pick].filter(
    ({ definition }) => definition.visible?.(props) ?? true,
  );

  return (
    <>
      {slots.map(({ Component, definition, key }) => {
        const Pending = definition.pending;

        return (
          <PluginComponent
            Component={Component}
            definition={definition}
            fallback={Pending ? <Pending /> : null}
            key={key}
            props={props}
          />
        );
      })}
    </>
  );
};

/**
 * Preloads visible plugin profile slots' chunks and message namespaces (and
 * visible tab title namespaces) from the profile loader so they paint in the
 * initial SSR HTML instead of streaming behind skeletons. A failed load does
 * not reject: the slot loads it again when it renders.
 */
export const warmProfileExtensions = async ({
  extension,
  locale,
  queryClient,
}: {
  extension: ProfileExtensionProps;
  locale: string;
  queryClient: QueryClient;
}): Promise<void> => {
  const registry = profileExtensions(getVitNodeConfig().plugins);
  const visibleSlots = [
    ...registry.title,
    ...registry.header,
    ...registry.sidebar,
  ].filter(({ definition }) => definition.visible?.(extension) ?? true);
  const visibleTabs = registry.tabs.filter(
    ({ definition }) => definition.visible?.(extension) ?? true,
  );

  const tasks: Promise<unknown>[] = [];

  for (const { definition } of visibleSlots) {
    tasks.push(definition.load().catch(() => undefined));
    if (definition.messages && definition.messages.length > 0) {
      tasks.push(
        queryClient
          .query({
            ...intlQueryOptions({
              locale,
              namespaces: messagesOf(definition),
            }),
            staleTime: "static",
          })
          .catch(() => undefined),
      );
    }
  }

  for (const { definition } of visibleTabs) {
    const titleNamespaces = namespacesOfTitle(definition.title);
    if (titleNamespaces.length > 0) {
      tasks.push(
        queryClient
          .query({
            ...intlQueryOptions({ locale, namespaces: titleNamespaces }),
            staleTime: "static",
          })
          .catch(() => undefined),
      );
    }
  }

  await Promise.all(tasks);
};
