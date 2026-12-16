import type { Context } from "hono";

import { filterMatchedEvent } from "@/events/spam";

import { findWordFilterHits } from "./matcher";
import { countWordFilterHits, loadCompiledWordFilters } from "./settings";
import { skipsWordFilter } from "./trust";

/** A profile field a word filter refused, and the words to remove. */
export interface ProfileTextRefusal {
  field: string;
  words: string[];
}

/**
 * Checks names and profile text against the word filters marked "Also apply
 * to profiles". Any match blocks the save - profiles are never rewritten.
 * Roles with `bypassWordFilter` skip it. Returns the first refused field,
 * or `null`. Emits `moderation.filter.matched`. Server-only.
 */
export const profileTextRefusal = async (
  c: Context,
  values: Record<string, null | string | undefined>,
  { userId }: { userId: null | number },
): Promise<null | ProfileTextRefusal> => {
  const user = c.get("user");
  if (user && (await skipsWordFilter(c, user))) return null;

  const filters = (await loadCompiledWordFilters(c)).filter(
    filter => filter.rule.applyToProfiles,
  );
  if (filters.length === 0) return null;

  const refused = Object.entries(values)
    .map(([field, value]) => ({
      field,
      hits: findWordFilterHits(value ?? "", filters),
    }))
    .find(({ hits }) => hits.length > 0);
  if (!refused) return null;

  const filterIds = [...new Set(refused.hits.map(hit => hit.filterId))];
  await countWordFilterHits(c, filterIds);
  await c.get("events").emit(filterMatchedEvent, {
    action: "reject",
    contentTypeId: "profile",
    filterIds,
    newMemberLink: false,
    userId,
  });

  return {
    field: refused.field,
    words: [...new Set(refused.hits.map(hit => hit.matched))],
  };
};
