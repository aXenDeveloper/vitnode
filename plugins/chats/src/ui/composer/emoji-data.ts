import type { EmojiItem } from "@tiptap/extension-emoji";

import { gitHubEmojis } from "@tiptap/extension-emoji";
import { matchEmojis } from "@vitnode/core/components/tiptap/emoji/match-emojis";

const CHARACTERS = gitHubEmojis.filter(item => !!item.emoji);

export const findEmojis = (query: string, limit: number): EmojiItem[] =>
  matchEmojis(CHARACTERS, query, limit);
