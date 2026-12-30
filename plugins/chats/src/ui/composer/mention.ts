import type { SuggestionOptions } from "@tiptap/suggestion";

import { Mention, type MentionOptions } from "@tiptap/extension-mention";
import { PluginKey } from "@tiptap/pm/state";
import { mergeAttributes, Node } from "@tiptap/react";

import type { MentionPerson } from "./use-mentionable";

import { MentionList } from "./mention-list";
import { renderSuggestion } from "./suggestion-popup";

export const mentionKey = new PluginKey("chatMention");

/** A member, or everyone in the conversation. */
export type MentionChoice =
  | { kind: "all" }
  | { kind: "member"; person: MentionPerson };

const MENTION_CLASS = "rounded-xs bg-current/10 px-0.5 font-medium";

/** `@all`. The server turns it into plain text for members who may not use it. */
export const MentionAllNode = Node.create({
  addOptions: () => ({ label: "all" }),
  atom: true,
  group: "inline",
  inline: true,
  name: "mentionAll",
  parseHTML: () => [{ tag: "span[data-mention-all]" }],
  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        class: MENTION_CLASS,
        "data-mention-all": "",
      }),
      `@${this.options.label}`,
    ];
  },
  renderText: () => "@all",
  selectable: false,
});

type ChatMentionSuggestion = Omit<
  SuggestionOptions<never, MentionChoice>,
  "editor"
>;

const suggestion: ChatMentionSuggestion = {
  char: "@",
  command: ({ editor, props, range }) => {
    const node =
      props.kind === "all"
        ? { type: "mentionAll" }
        : {
            attrs: {
              id: props.person.id,
              label: props.person.name,
              nameCode: props.person.nameCode,
            },
            type: "mention",
          };
    editor
      .chain()
      .focus()
      .insertContentAt(range, [node, { text: " ", type: "text" }])
      .run();
  },
  // The list finds the members itself, so it can show loading and no-match states.
  items: () => [],
  placement: "top-start",
  pluginKey: mentionKey,
  render: renderSuggestion(MentionList),
};

/** A member of this conversation. Its id is what counts; the server checks it and rewrites the name. */
export const ChatMention = Mention.extend<MentionOptions<never, MentionChoice>>(
  {
    addAttributes: () => ({
      id: { default: null },
      label: { default: null },
      nameCode: { default: null },
    }),
    // Pasted mentions would name members of another conversation: keep their text only.
    parseHTML: () => [],
  },
).configure({
  deleteTriggerWithBackspace: true,
  HTMLAttributes: { class: MENTION_CLASS },
  renderHTML: ({ node, options }) => [
    "span",
    options.HTMLAttributes,
    `@${String(node.attrs.label)}`,
  ],
  renderText: ({ node }) => `@${String(node.attrs.label)}`,
  suggestion,
});
