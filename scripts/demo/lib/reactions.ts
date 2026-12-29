import type { DemoReaction, DemoReactions } from "../forum/conversations";
import type { DemoContext } from "../types";

import { api, CORE_PLUGIN } from "./client";

/** Accounts that never react: the spammer. */
const NON_REACTORS = new Set(["deals"]);

/**
 * Members other than `authors` react to `target`: as `wanted` says, or with up
 * to two likes. Returns the reactions for the timeline, dated with `within`.
 */
export const reactToPost = async <T extends string>(
  { activity, members, random }: DemoContext,
  {
    authors,
    pluginId,
    target,
    wanted,
    within,
  }: {
    authors: readonly string[];
    pluginId: string;
    target: { at: Date; id: number; type: T };
    wanted: DemoReactions | undefined;
    within: (from: Date, hours: number) => Date;
  },
) => {
  const plan: [DemoReaction, number][] = wanted
    ? (Object.entries(wanted) as [DemoReaction, number][])
    : [["like", Math.floor(random() * 3)]];
  const pool = members
    .filter(m => !NON_REACTORS.has(m.handle) && !authors.includes(m.handle))
    .sort(() => random() - 0.5);
  const reactions: { at: string; id: number; type: T; userId: number }[] = [];
  for (const [reaction, wantedCount] of plan) {
    for (const who of pool.splice(0, wantedCount)) {
      await who.client.send(api(CORE_PLUGIN, "/reactions"), {
        body: { id: String(target.id), pluginId, reaction, type: target.type },
        method: "PUT",
      });
      // Most reactions come within a day, a few up to three days later.
      const at = within(target.at, random() < 0.8 ? 24 : 72);
      reactions.push({
        at: at.toISOString(),
        id: target.id,
        type: target.type,
        userId: who.id,
      });
      activity(who.id, at);
    }
  }

  return reactions;
};
