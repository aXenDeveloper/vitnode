/**
 * The topic prefixes (AdminCP → Forum → Prefixes): one list for every forum,
 * with emoji, icons, no icon at all, colors and one only the team may use.
 * Which forums offer each, and in what order, is the forum's own `prefixes`
 * in `conversations.ts`. Everything goes through the AdminCP's API.
 */
import type { PrefixColor } from "../../../plugins/forum/src/content/prefix";
import type { DemoContext } from "../types";
import type { DemoForum } from "./conversations";

import { answerOf, api, type Client } from "../lib/client";

const PREFIXES_ADMIN = api("@vitnode/forum", "/admin/prefixes");

interface DemoPrefix {
  color?: PrefixColor;
  icon?: string;
  /** Also what forums and topics call it. */
  name: string;
  namePl: string;
  /** Only these demo roles (keys of `DEMO_ROLES`) may choose it. */
  roles?: string[];
}

const DEMO_PREFIXES: DemoPrefix[] = [
  { name: "Question", namePl: "Pytanie", icon: "icon:question", color: "blue" },
  { name: "Guide", namePl: "Poradnik", icon: "icon:book-open", color: "green" },
  { name: "Recipe", namePl: "Przepis", icon: "emoji:☕", color: "orange" },
  { name: "Problem", namePl: "Problem", icon: "icon:warning", color: "red" },
  {
    name: "Discussion",
    namePl: "Dyskusja",
    icon: "icon:chats",
    color: "purple",
  },
  { name: "Tasting notes", namePl: "Notatki z degustacji", color: "yellow" },
  {
    name: "Roast log",
    namePl: "Dziennik palenia",
    icon: "emoji:🔥",
    color: "dark_orange",
  },
  { name: "Deal", namePl: "Okazja", icon: "icon:tag", color: "teal" },
  { name: "Event", namePl: "Wydarzenie", icon: "emoji:📅" },
  { name: "Survey", namePl: "Ankieta", icon: "icon:list-checks" },
  {
    name: "Official",
    namePl: "Oficjalne",
    icon: "icon:seal-check",
    color: "dark_blue",
    roles: ["team"],
  },
  // No topic has it yet, so the AdminCP offers to delete it.
  { name: "Solved", namePl: "Rozwiązane", icon: "icon:check-circle" },
];

/** Every forum of the tree, flat. */
const flat = (forums: readonly DemoForum[]): DemoForum[] =>
  forums.flatMap(forum => [forum, ...flat(forum.children ?? [])]);

/**
 * Creates the prefixes as the administrator and puts them in their forums in
 * the order the data lists them. Returns each prefix's id by its name.
 */
export const seedDemoPrefixes = async (
  { admin, log, role, save }: DemoContext,
  forums: readonly DemoForum[],
  forumIds: ReadonlyMap<string, number>,
  created: number[],
): Promise<Map<string, number>> => {
  const ids = new Map<string, number>();
  for (const { color, icon, name, namePl, roles } of DEMO_PREFIXES) {
    const { id } = await admin.send<{ id: number }>(PREFIXES_ADMIN, {
      body: {
        color: color ?? null,
        forumIds: [],
        icon: icon ?? null,
        name: [
          { languageCode: "en", value: name },
          { languageCode: "pl", value: namePl },
        ],
        roleIds: roles ? roles.map(role) : null,
      },
      method: "POST",
    });
    ids.set(name, id);
    created.push(id);
    await save();
  }
  for (const forum of flat(forums)) {
    if (!forum.prefixes) continue;
    const prefixes = forum.prefixes.map(name => {
      const id = ids.get(name);
      if (id === undefined) throw new Error(`No demo prefix "${name}".`);

      return id;
    });
    await admin.send(
      `${api("@vitnode/forum", "/admin/content/forum_forums")}/${String(forumIds.get(forum.key))}`,
      {
        body: {
          metadata: {
            prefixes: prefixes.join(","),
            prefixRequired: forum.prefixRequired ?? false,
          },
        },
        method: "PATCH",
      },
    );
  }
  log(`prefixes: ${String(ids.size)}`);

  return ids;
};

/** Deletes the prefixes a run created, once its topics are gone. */
export const cleanupDemoPrefixes = async (
  admin: Client,
  ids: readonly number[],
  log: (line: string) => void,
  refuse: (line: string) => void,
): Promise<void> => {
  for (const id of ids) {
    const result = await admin.request(`${PREFIXES_ADMIN}/${String(id)}`, {
      method: "DELETE",
    });
    if (!result.ok && result.status !== 404) {
      refuse(`prefix ${String(id)}: ${answerOf(result)}`);
    }
  }
  log(`prefixes deleted: ${String(ids.length)}`);
};
