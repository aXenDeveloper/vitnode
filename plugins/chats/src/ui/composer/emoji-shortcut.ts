import type { EmojiItem } from "@tiptap/extension-emoji";

import { PluginKey } from "@tiptap/pm/state";
import { Extension } from "@tiptap/react";
import { Suggestion } from "@tiptap/suggestion";

import { EmojiList } from "./emoji-list";
import { renderSuggestion } from "./suggestion-popup";

export const emojiShortcutKey = new PluginKey("chatEmojiShortcut");
const MIN_QUERY = 2;
const MAX_ITEMS = 8;

/**
 * `:smile` picks an emoji and writes it as a character. The emoji list is large,
 * so it is read when the second letter is typed.
 */
export const EmojiShortcut = Extension.create({
  addProseMirrorPlugins() {
    return [
      Suggestion<EmojiItem, EmojiItem>({
        char: ":",
        command: ({ editor, props, range }) => {
          editor
            .chain()
            .focus()
            .insertContentAt(range, `${props.emoji ?? ""} `)
            .run();
        },
        editor: this.editor,
        items: async ({ query }) => {
          if (query.length < MIN_QUERY) return [];
          const { findEmojis } = await import("./emoji-data");

          return findEmojis(query, MAX_ITEMS);
        },
        minQueryLength: MIN_QUERY,
        placement: "top-start",
        pluginKey: emojiShortcutKey,
        render: renderSuggestion(EmojiList),
      }),
    ];
  },
  name: "emojiShortcut",
});
