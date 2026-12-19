import { defineContentContainer, field } from "@vitnode/api/content";

import { forumRef } from "./refs";
import { FORUM_SOLUTION_SETTING_VALUES } from "./solution-settings";

export const forumContainers = defineContentContainer({
  id: forumRef.id,

  localization: { defaultLocale: "en" },

  fields: {
    description: field.textarea({
      localized: true,
      maxLength: 500,
      nullable: true,
    }),
    icon: field.icon({ nullable: true }),
    // Tints the forum's icon tile on the public pages.
    color: field.color({ nullable: true }),
    // Whether topic starters may mark a best answer: this forum's own choice,
    // or `inherit` to follow its parent. A top-level forum that inherits has
    // solutions off. See `resolveForumSolutions` in `solution-settings.ts`.
    solutions: field.enum({
      defaultValue: "inherit",
      display: "radio",
      length: 16,
      values: FORUM_SOLUTION_SETTING_VALUES,
    }),
  },

  hierarchy: { maxDepth: 4 },

  // Per-forum view, read, reply and download rules, set in the AdminCP. Every
  // action starts open to everyone; replying still needs a signed-in member,
  // as it always did.
  access: true,
  ordering: { mode: "manual" },

  policies: {
    defaults: {
      publish: "immediate",
      edits: "immediate",
      authorEdit: "always",
    },
  },

  // Members follow a forum to hear about new topics in it.
  follow: true,

  publicApi: {
    path: "forums",
    fields: ["description", "icon", "color"],
  },

  // The page `routes.ts` serves; the AdminCP previews it beside the slug.
  delivery: { indexPath: "/forum", path: "/forum/:slug" },

  admin: { path: "forum/forums" },
});
