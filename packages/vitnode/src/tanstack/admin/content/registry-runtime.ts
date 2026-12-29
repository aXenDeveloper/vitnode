import type { ContentFrontendRegistry } from "@/content/admin/registry";

export type ContentRegistryLoader = () => Promise<ContentFrontendRegistry>;

let loadRegistry: ContentRegistryLoader | undefined;

/**
 * Registers where the Content Engine's admin screens read their registry from:
 * the app's own `content-registry.gen.ts`, built from the plugins it
 * configured. Core cannot import that file, and must not: it carries every
 * content type's editor fields and form layouts.
 *
 * Call it from a module the router entry imports, the way `configureIntl` is
 * called. It takes a thunk, so nothing is loaded until an admin opens a content
 * screen.
 */
export const configureContentRegistry = (
  loader: ContentRegistryLoader,
): void => {
  loadRegistry = loader;
};

export const getContentRegistryLoader = (): ContentRegistryLoader => {
  if (!loadRegistry) {
    throw new Error(
      "[VitNode] The Content Engine's admin registry is not configured - call `configureContentRegistry(() => import('./generated/content-registry.gen').then(m => m.contentRegistry))` from a module your router entry imports.",
    );
  }

  return loadRegistry;
};

/** Drops the registered loader. Exported for tests. */
export const resetContentRegistry = (): void => {
  loadRegistry = undefined;
};
