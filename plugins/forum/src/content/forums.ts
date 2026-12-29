import { defineContentContainer, field } from "@vitnode/api/content";

import { forumRef } from "./refs";
import { FORUM_SOLUTION_SETTING_VALUES } from "./solution-settings";

export const forumContainers = defineContentContainer({
  id: forumRef.id,

  localization: { defaultLocale: "en" },

  fields: {
    redirectUrl: field.text({ maxLength: 2048, nullable: true }),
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
    autoClose: field.enum({
      defaultValue: "off",
      display: "radio",
      length: 16,
      values: ["off", "week", "month", "quarter", "year"] as const,
    }),
    // Whether members may add a poll to a new topic here. On for every forum,
    // those saved before the setting too; see `forumPollSettingsOf`.
    polls: field.boolean({ defaultValue: true }),
    // Lets a poll here show results to readers who have not voted. Off: an
    // "always" poll shows them after voting.
    pollResultsBeforeVote: field.boolean({
      defaultValue: false,
      visibleWhen: { equals: true, field: "polls" },
    }),
  },

  redirectField: "redirectUrl",
  hierarchy: { maxDepth: 4 },

  // Per-forum view, read, new topic, reply and download rules, set in the
  // AdminCP. Every action starts open to everyone; posting and replying still
  // need a signed-in member, as they always did.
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
    fields: [
      "description",
      "icon",
      "color",
      "polls",
      "pollResultsBeforeVote",
      "redirectUrl",
    ],
  },

  // The page `routes.ts` serves; the AdminCP previews it beside the slug.
  delivery: { indexPath: "/forum", path: "/forum/:slug" },

  admin: { path: "forum/forums" },
});
