/**
 * The demo's word filters (AdminCP → Moderation → Word filter): one of every
 * kind, so the table, its facets and the test show real variety - masks with
 * and without a replacement, words held for approval, words refused, a couple
 * turned off, some that skip profiles. They go in through the AdminCP import
 * API before the forum runs, so the forum's filtered posts (`filtered` in
 * `forum/conversations.ts`) meet them and the hit counts fill in by themselves.
 *
 * None of these words appear anywhere else in the demo's text: everything
 * else posts untouched.
 */
import type { Client } from "./lib/client";

import { api, CORE_PLUGIN } from "./lib/client";

const WORD_FILTERS = api(CORE_PLUGIN, "/admin/word-filters");

export interface DemoWordFilter {
  action: "moderate" | "reject" | "replace";
  /** Also refuses names and headlines that match. Default `true`. */
  applyToProfiles?: boolean;
  /** Default `true`. */
  enabled?: boolean;
  match: "contains" | "word";
  pattern: string;
  /** For `replace`; unset masks each character with `*`. */
  replacement?: string;
}

export const DEMO_WORD_FILTERS: readonly DemoWordFilter[] = [
  // Masked as `****`.
  { pattern: "damn", match: "word", action: "replace" },
  {
    pattern: "crap",
    match: "word",
    action: "replace",
    applyToProfiles: false,
  },
  // Masked with a friendlier word.
  {
    pattern: "noob",
    match: "word",
    action: "replace",
    replacement: "newcomer",
  },
  {
    pattern: "idiot*",
    match: "word",
    action: "replace",
    replacement: "friend",
  },
  // Saved, but wait in Moderator CP → Approvals.
  { pattern: "casino*", match: "word", action: "moderate" },
  { pattern: "crypto giveaway", match: "word", action: "moderate" },
  {
    pattern: "dm me on telegram",
    match: "word",
    action: "moderate",
    applyToProfiles: false,
  },
  {
    pattern: "promo code",
    match: "word",
    action: "moderate",
    applyToProfiles: false,
  },
  // Refused: the member is asked to remove the words.
  { pattern: "buy followers", match: "contains", action: "reject" },
  { pattern: "free robux", match: "word", action: "reject" },
  { pattern: "onlyfans", match: "contains", action: "reject" },
  // Kept on the list, but off.
  { pattern: "viagra", match: "contains", action: "reject", enabled: false },
  {
    pattern: "sportsbook*",
    match: "contains",
    action: "moderate",
    enabled: false,
  },
];

/**
 * Imports {@link DEMO_WORD_FILTERS}. Filters already on the list (same word
 * and match) are left as they are; the ids this run added go to `onCreated`,
 * so cleanup deletes only those.
 */
export const seedDemoWordFilters = async ({
  admin,
  log,
  onCreated,
}: {
  admin: Client;
  log: (line: string) => void;
  onCreated: (ids: number[]) => Promise<void>;
}) => {
  const result = await admin.request<{ created: number[]; updated: number[] }>(
    `${WORD_FILTERS}/import`,
    {
      body: {
        filters: DEMO_WORD_FILTERS.map(filter => ({
          action: filter.action,
          applyToProfiles: filter.applyToProfiles ?? true,
          enabled: filter.enabled ?? true,
          match: filter.match,
          pattern: filter.pattern,
          replacement: filter.replacement ?? null,
        })),
        overwrite: false,
      },
      method: "POST",
    },
  );
  if (!result.ok) {
    log(
      `word filters: ${String(result.status)} ${JSON.stringify(result.data).slice(0, 200)}; the forum posts meant for them go through unfiltered`,
    );

    return;
  }
  await onCreated(result.data.created);
  log(
    `word filters: ${String(DEMO_WORD_FILTERS.length)} (${String(DEMO_WORD_FILTERS.length - result.data.created.length)} already there)`,
  );
};

/** Deletes the filters a run added. */
export const cleanupDemoWordFilters = async (
  admin: Client,
  ids: number[],
  log: (line: string) => void,
) => {
  if (ids.length === 0) return;
  const result = await admin.request<{ ids: number[] }>(
    `${WORD_FILTERS}/bulk-delete`,
    { body: { ids }, method: "POST" },
  );
  log(
    result.ok
      ? `word filters: ${String(result.data.ids.length)} deleted`
      : `word filters: ${String(result.status)}, left in place`,
  );
};
