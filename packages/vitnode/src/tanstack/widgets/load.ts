import type { QueryClient } from "@tanstack/react-query";

import type { AnyEditablePageDefinition } from "@/content/editor";

import { isSharedRenderRequest } from "../prerender";
import {
  moderatorPermissionsQueryOptions,
  pageLayoutQueryOptions,
} from "./query";

/**
 * Loads the public layout so {@link PageWidgets} can render the zones on the
 * server. Shared HTML leaves moderator permissions to the browser. Otherwise
 * a cached guest answer would also keep a signed-in editor from editing.
 */
export const loadPageWidgets = async (
  queryClient: QueryClient,
  page: AnyEditablePageDefinition,
): Promise<undefined> => {
  await Promise.all([
    queryClient.query({
      ...pageLayoutQueryOptions(page.id),
      staleTime: "static",
    }),
    isSharedRenderRequest()
      ? undefined
      : queryClient.query({
          ...moderatorPermissionsQueryOptions(),
          staleTime: "static",
        }),
  ]);

  return undefined;
};
