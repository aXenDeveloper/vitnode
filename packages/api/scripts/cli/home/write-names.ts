import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

interface Messages {
  [key: string]: Messages | string;
}

/** The app's own messages, which win over those of every plugin. */
const MESSAGES_FILE = "src/locales/app/en.json";
const HOME_ROUTE = "src/routes/_main/index.tsx";
/** The button to each plugin that a new app's home page has. */
const HOME_BUTTON = /(href: "\/([a-z-]+)".*?label: )"(?:Open|Read) the \2"/g;
/** What only staff read, and the forms that talk about one of many. */
const KEPT = new Set(["admin", "content", "topics"]);

/** The messages that say nothing but the plugin's name, with the new one. */
const renamed = (messages: Messages, from: string, to: string): Messages =>
  Object.fromEntries(
    Object.entries(messages).flatMap<[string, Messages | string]>(
      ([key, value]) => {
        if (typeof value !== "string") {
          const inside = renamed(value, from, to);

          return Object.keys(inside).length > 0 ? [[key, inside]] : [];
        }
        // `{name} - Blog - page {page}`
        const parts = value.split(" - ");

        return parts.includes(from)
          ? [[key, parts.map(part => (part === from ? to : part)).join(" - ")]]
          : [];
      },
    ),
  );

const merged = (into: Messages, from: Messages): Messages => {
  const result = { ...into };
  for (const [key, value] of Object.entries(from)) {
    const current = result[key];
    result[key] =
      typeof value === "string" || typeof current !== "object"
        ? value
        : merged(current, value);
  }

  return result;
};

/** What one plugin is called on this site, by `names:` of the setup file. */
export interface PluginName {
  /** Its own messages, by their namespace. */
  messages: Messages;
  name: string;
  pluginId: string;
}

/**
 * Calls plugins by other names, such as "News" for the blog: in the menu, on
 * their pages and on the home page's buttons. Their addresses stay. Resolves
 * with the files it wrote.
 */
export const writeNames = (
  names: readonly PluginName[],
  root: string,
): string[] => {
  const written: string[] = [];
  const edit = (path: string, change: (source: string) => string) => {
    const file = join(root, path);
    if (!existsSync(file)) return;
    const source = readFileSync(file, "utf8");
    const changed = change(source);
    if (changed === source) return;
    writeFileSync(file, changed);
    written.push(path);
  };

  edit(MESSAGES_FILE, source => {
    const before = JSON.parse(source) as Messages;
    let after = before;
    for (const { messages, name, pluginId } of names) {
      const own = messages[pluginId];
      if (typeof own !== "object" || typeof own.title !== "string") continue;
      const shown = Object.fromEntries(
        Object.entries(own).filter(([key]) => !KEPT.has(key)),
      );
      after = merged(after, { [pluginId]: renamed(shown, own.title, name) });
    }

    return JSON.stringify(after) === JSON.stringify(before)
      ? source
      : `${JSON.stringify(after, null, 2)}\n`;
  });
  edit(HOME_ROUTE, source =>
    source.replaceAll(HOME_BUTTON, (match, start: string, key: string) => {
      const found = names.find(({ pluginId }) => pluginId.endsWith(`/${key}`));

      return found ? start + JSON.stringify(found.name) : match;
    }),
  );

  return written;
};
