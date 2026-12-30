import type { Context } from "hono";

import { filterPlainText } from "@vitnode/api/lib/moderation/spam/matcher";
import { loadCompiledWordFilters } from "@vitnode/api/lib/moderation/spam/settings";
import { skipsWordFilter } from "@vitnode/api/lib/moderation/spam/trust";

import { zodText } from "@/contract/text";

import type { Actor } from "./viewer";

import { refuse } from "./errors";

export const zodGroupName = zodText().trim().min(1).max(80);
export const zodGroupDescription = zodText().trim().max(500);

/** The site's word filters over a group's name or description. */
export const cleanGroupText = async (
  c: Context,
  viewer: Actor,
  text: string,
): Promise<string> => {
  const filters = await loadCompiledWordFilters(c);
  if (filters.length === 0 || (await skipsWordFilter(c, viewer))) return text;
  const { hits, value } = filterPlainText(text, filters);
  // Nobody reviews chats, so what would wait for a moderator is refused too.
  if (hits.some(hit => hit.action !== "replace")) refuse("blocked_words");

  return value;
};
