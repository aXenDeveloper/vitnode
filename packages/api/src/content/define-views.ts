import type {
  ContentViewsInput,
  ResolvedContentPublicApiConfig,
  ResolvedContentViewsConfig,
} from "./types";

import { ContentEngineError } from "./errors";

/**
 * Resolves `views` on a content type. A view is counted when a reader opens a
 * record they may read, so it needs the public API that decides that.
 */
export const resolveViews = (
  id: string,
  // Checked at runtime: untyped callers can pass anything.
  views: ContentViewsInput | undefined,
  { publicApi }: { publicApi: ResolvedContentPublicApiConfig },
): ResolvedContentViewsConfig => {
  if (views !== undefined && typeof views !== "boolean") {
    throw new ContentEngineError("views is `true` or `false`.", {
      contentTypeId: id,
    });
  }
  if (views !== true) return { enabled: false };
  if (!publicApi.enabled) {
    throw new ContentEngineError(
      "views needs `publicApi`. A view is counted when a reader opens a record they may read, and the public API is what decides that.",
      { contentTypeId: id },
    );
  }

  return { enabled: true };
};
