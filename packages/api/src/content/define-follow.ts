import type {
  ResolvedContentFollowConfig,
  ResolvedContentPublicApiConfig,
} from "./types";

import { ContentEngineError } from "./errors";

/**
 * Resolves `follow` on a content type. Following is about reading a record's
 * thread, so it needs the public API that decides who may read it.
 */
export const resolveFollow = <TFollow extends boolean>(
  id: string,
  // Checked at runtime: untyped callers can pass anything.
  follow: unknown,
  { publicApi }: { publicApi: ResolvedContentPublicApiConfig },
): ResolvedContentFollowConfig<TFollow> => {
  if (follow !== undefined && typeof follow !== "boolean") {
    throw new ContentEngineError("follow is `true` or `false`.", {
      contentTypeId: id,
    });
  }
  if (follow !== true) {
    return { enabled: false } as ResolvedContentFollowConfig<TFollow>;
  }
  if (!publicApi.enabled) {
    throw new ContentEngineError(
      "follow needs `publicApi`. Members follow what they can read, and the public API is what decides that.",
      { contentTypeId: id },
    );
  }

  return { enabled: true } as ResolvedContentFollowConfig<TFollow>;
};
