import type { Context } from "hono";

import { inArray, sql } from "drizzle-orm";

import { core_moderation_word_filters } from "@/database/content-filters";
import { filterMatchedEvent } from "@/events/spam";

import { runSpamCheck, spamAdapterOf, spamRequestFacts } from "./check";
import { findWordFilterHits } from "./matcher";
import { loadCompiledWordFilters, loadSpamSettings } from "./settings";
import { canBypassContentFilters } from "./trust";

/** A profile field a word filter refused, and the words to remove. */
export interface ProfileTextRefusal {
  field: string;
  words: string[];
}

/**
 * Checks names and profile text against the word filters marked "Also apply
 * to profiles". Any match blocks the save - profiles are never rewritten.
 * Staff who may bypass the filters skip it. Returns the first refused field,
 * or `null`. Emits `moderation.filter.matched`. Server-only.
 */
export const profileTextRefusal = async (
  c: Context,
  values: Record<string, null | string | undefined>,
  { userId }: { userId: null | number },
): Promise<null | ProfileTextRefusal> => {
  const user = c.get("user");
  if (user && (await canBypassContentFilters(c, user))) return null;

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
  await c
    .get("db")
    .update(core_moderation_word_filters)
    .set({ hits: sql`${core_moderation_word_filters.hits} + 1` })
    .where(inArray(core_moderation_word_filters.id, filterIds))
    .catch(() => undefined);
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

/**
 * Asks the spam service about a sign-up when AdminCP → Moderation → Spam has
 * sign-up checks on. `true` means refuse it. A service that fails or times
 * out lets the sign-up through. Server-only.
 */
export const isSpamSignUp = async (
  c: Context,
  { email, name }: { email: string; name: string },
): Promise<boolean> => {
  if (!spamAdapterOf(c)) return false;
  if (!(await loadSpamSettings(c)).checkSignUps) return false;

  const result = await runSpamCheck(
    c,
    { ...spamRequestFacts(c), email, kind: "sign_up", name },
    { userId: null },
  );

  return result.verdict === "spam";
};
