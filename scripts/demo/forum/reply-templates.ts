/**
 * The replies moderators share in a forum (**Reply templates** in the comment
 * composer). Each forum has its own list, and staff post two of these in
 * `moderation-topics.ts`.
 */
import type { DemoContext } from "../types";

import { api } from "../lib/client";

interface DemoReplyTemplate {
  body: string;
  title: string;
}

export const DUPLICATE_REPLY: DemoReplyTemplate = {
  title: "Merged with an older topic",
  body: "We already have a topic about this, so we're moving the replies there. Check the marked answer first, it may be all you need.",
};

export const SPLIT_REPLY: DemoReplyTemplate = {
  title: "Moved to its own topic",
  body: "Part of this conversation deserves its own topic, so we're moving those replies there. Keep going here with the original question.",
};

const DETAILS_REPLY: DemoReplyTemplate = {
  title: "Ask for the recipe",
  body: "Can you share your dose, yield, brew time and grinder setting? With those four, someone here can usually spot the problem.",
};

const WARRANTY_REPLY: DemoReplyTemplate = {
  title: "Check the warranty first",
  body: "Before you open it up, check whether it's still under warranty. Most makers stop covering it once the seals are broken.",
};

/** By forum, as keys of `DEMO_FORUMS`. */
const DEMO_REPLY_TEMPLATES: Record<string, DemoReplyTemplate[]> = {
  espresso: [DETAILS_REPLY, DUPLICATE_REPLY, SPLIT_REPLY],
  filter: [DETAILS_REPLY, DUPLICATE_REPLY, SPLIT_REPLY],
  grinders: [WARRANTY_REPLY, DUPLICATE_REPLY],
  machines: [WARRANTY_REPLY, DUPLICATE_REPLY, SPLIT_REPLY],
};

/**
 * Saves the templates as staff. They go away with their forum on cleanup.
 * Returns `false`, saving none, on a Forum plugin from before reply templates;
 * merging and splitting topics came with them.
 */
export const seedDemoReplyTemplates = async (
  { log, member }: DemoContext,
  forumIds: ReadonlyMap<string, number>,
): Promise<boolean> => {
  const staff = member("staff").client;
  let saved = 0;
  for (const [key, templates] of Object.entries(DEMO_REPLY_TEMPLATES)) {
    const forumId = forumIds.get(key);
    if (forumId === undefined) {
      throw new Error(`Unknown forum "${key}" for reply templates.`);
    }
    const path = api(
      "@vitnode/forum",
      `/forum/forums/${String(forumId)}/reply-templates`,
    );
    if ((await staff.request(path)).status === 404) {
      log("reply templates, merged and split topics: not in this version");

      return false;
    }
    for (const [expectedVersion, template] of templates.entries()) {
      await staff.send(path, {
        body: { change: { action: "create", ...template }, expectedVersion },
        method: "POST",
      });
      saved++;
    }
  }
  log(
    `reply templates: ${String(saved)} in ${String(Object.keys(DEMO_REPLY_TEMPLATES).length)} forums`,
  );
  return true;
};
