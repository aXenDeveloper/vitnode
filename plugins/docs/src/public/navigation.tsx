import type { Item, Node, Root } from "fumadocs-core/page-tree";

import { sanitizeRichTextHref } from "@vitnode/api/content/rich-text";
import {
  componentNameToIconName,
  parseEmojiIcon,
} from "@vitnode/api/lib/emoji-icon";
import { DynamicIcon } from "@vitnode/core/components/ui/dynamic-icon";

import type { Entry } from "./catalog";

const iconFor = (name?: string) => {
  if (!name) return undefined;
  const parsed = parseEmojiIcon(name);
  if (parsed?.type === "emoji") return <span aria-hidden>{parsed.value}</span>;
  return (
    <DynamicIcon
      name={parsed?.value ?? componentNameToIconName(name)}
      weight={parsed?.weight}
    />
  );
};

const nodes = (entries: Entry[]): Node[] =>
  entries.flatMap((entry): Node[] => {
    const icon = iconFor(entry.icon);
    const name = entry.name;
    if (entry.kind === "separator") return [{ type: "separator", icon, name }];
    const url = sanitizeRichTextHref(entry.href);
    const page: Item | undefined = url
      ? { type: "page", name, icon, url, external: entry.external }
      : undefined;
    if (entry.kind === "folder") {
      const children = nodes(entry.children ?? []);
      if (!children.length && !entry.root) return page ? [page] : [];
      return [
        {
          type: "folder",
          children,
          name,
          icon,
          root: entry.root,
          index: page,
        },
      ];
    }
    return page ? [page] : [];
  });

/** Build trusted React elements locally. Never deserialize admin labels as HTML. */
export const navigation = (root: Entry, name: string): Root => ({
  name,
  children: nodes(root.children ?? []),
});

export const directoryPages = (entries: Entry[]): Item[] =>
  nodes(entries).flatMap((node): Item[] => {
    if (node.type === "page") return [node];
    if (node.type !== "folder") return [];
    if (node.index) return [node.index];
    const pending = node.children.slice();
    while (pending.length) {
      const first = pending.shift();
      if (first?.type === "page")
        return [{ ...first, name: node.name, icon: node.icon }];
      if (first?.type === "folder") {
        if (first.index)
          return [{ ...first.index, name: node.name, icon: node.icon }];
        pending.unshift(...first.children);
      }
    }
    return [];
  });
