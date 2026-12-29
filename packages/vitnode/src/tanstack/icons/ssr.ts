import type { AnyRouter } from "@tanstack/react-router";

import type {
  PhosphorIconCollector,
  PhosphorIconSnapshot,
} from "@/components/ui/icon-registry";

import {
  createPhosphorIconCollector,
  preloadAllPhosphorIcons,
  seedPhosphorIcons,
} from "@/components/ui/icon-registry";

export interface PhosphorIconsDehydratedState {
  phosphorIcons?: PhosphorIconSnapshot | Promise<PhosphorIconSnapshot>;
}

const collectors = new WeakMap<AnyRouter, PhosphorIconCollector>();

export const phosphorIconCollectorOf = (
  router: AnyRouter | undefined,
): PhosphorIconCollector | undefined =>
  router ? collectors.get(router) : undefined;

const iconsRenderedBy = async (
  router: AnyRouter,
  collector: PhosphorIconCollector,
): Promise<PhosphorIconSnapshot> =>
  new Promise(resolve => {
    const settle = () => {
      resolve(collector.snapshot());
    };

    if (!router.serverSsr) {
      settle();

      return;
    }

    router.serverSsr.onRenderFinished(settle);
    router.serverSsr.onCleanup(settle);
  });

/**
 * Makes icons rendered by name (dynamic Phosphor icons, e.g. a plugin's or a
 * search result's) appear in the server HTML and hydrate without a flash: the
 * server records which icons a render used and sends them with the dehydrated
 * router state, and the client seeds its registry from it. Call it once in
 * `getRouter()`, after creating the router; it wraps the router's existing
 * `dehydrate`/`hydrate`.
 */
export const setupPhosphorIconSsr = ({
  router,
}: {
  router: AnyRouter;
}): void => {
  const collector = createPhosphorIconCollector();

  collectors.set(router, collector);

  if (router.isServer) {
    const warm = preloadAllPhosphorIcons();
    const dehydrate = router.options.dehydrate;

    router.options.dehydrate = async () => {
      await warm;

      const phosphorIcons = iconsRenderedBy(router, collector);

      return { ...(await dehydrate?.()), phosphorIcons };
    };

    return;
  }

  const hydrate = router.options.hydrate;

  router.options.hydrate = async (
    dehydrated: PhosphorIconsDehydratedState | undefined,
  ) => {
    await hydrate?.(dehydrated);

    const phosphorIcons = await dehydrated?.phosphorIcons;

    if (phosphorIcons) seedPhosphorIcons(phosphorIcons);
  };
};
