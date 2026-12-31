import type { ContentApiTarget } from "@/views/admin/views/content/content-request";

import { contentFrontendRegistry } from "@/content/index";

import { contentApiTarget } from "./query";

/** @throws {Error} For a content type that no plugin registered. */
export const targetFor = (contentTypeId: string): ContentApiTarget => {
  const entry = contentFrontendRegistry().byId(contentTypeId);

  if (!entry) throw new Error(`Unknown content type "${contentTypeId}".`);

  return contentApiTarget(entry.definition, entry.pluginId);
};
