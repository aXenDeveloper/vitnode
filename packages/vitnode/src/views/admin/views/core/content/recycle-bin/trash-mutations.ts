import type { ContentTrashResult } from "@vitnode/api/content";

import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";

/** One request's per-row outcomes, or the status that refused it whole. */
export type ContentTrashMutation =
  | { error: { status: number }; results?: undefined }
  | { error?: undefined; results: ContentTrashResult[] };

const outcomeOf = async (response: Response): Promise<ContentTrashMutation> => {
  if (!response.ok) return { error: { status: response.status } };

  const body = (await response.json()) as { results: ContentTrashResult[] };

  return { results: body.results };
};

/**
 * Restores Recycle Bin entries with the state they had before, one outcome per
 * id. Also the Undo of a "Move to Recycle Bin" toast.
 */
export const restoreContentTrashInBrowser = async (
  ids: number[],
): Promise<ContentTrashMutation> => {
  try {
    return await outcomeOf(
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { ids } },
        method: "post",
        module: "admin/content-trash",
        options: { credentials: "include" },
        path: "/restore",
      }),
    );
  } catch {
    return { error: { status: 500 } };
  }
};

/**
 * Purges entries for good. Each carries the descendant count the admin
 * confirmed; the fetcher asks a member with two-factor authentication to
 * confirm it is them first, and retries.
 */
export const purgeContentTrashInBrowser = async (
  items: { expectedDescendants: number; id: number }[],
): Promise<ContentTrashMutation> => {
  try {
    return await outcomeOf(
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { items } },
        method: "post",
        module: "admin/content-trash",
        options: { credentials: "include" },
        path: "/purge",
      }),
    );
  } catch {
    return { error: { status: 500 } };
  }
};

/** How many rows went through, and the refusals grouped by code. */
export const summarizeContentTrashResults = (
  results: readonly ContentTrashResult[],
): { done: number; refused: Map<string, number> } => {
  const refused = new Map<string, number>();
  let done = 0;
  for (const result of results) {
    if (result.ok) {
      done++;
      continue;
    }
    const code = result.code ?? "unknown";
    refused.set(code, (refused.get(code) ?? 0) + 1);
  }

  return { done, refused };
};
