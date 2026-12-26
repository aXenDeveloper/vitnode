import type { PhosphorIconData } from "@vitnode/core/components/ui/phosphor";
import type { Root } from "fumadocs-core/page-tree";
import type { SerializedPageTree } from "fumadocs-core/source/client";

import { renderIcon } from "@vitnode/core/components/ui/phosphor";
import { visit } from "fumadocs-core/page-tree";
import { deserializePageTree } from "fumadocs-core/source/client";
import React from "react";

export type DocsPageTreeIcons = Record<string, PhosphorIconData>;

const iconElement = (icon: PhosphorIconData | undefined) =>
  icon ? <span>{renderIcon(icon, {})}</span> : undefined;

/**
 * `deserializePageTree` renders a string `icon` as raw HTML, but the server
 * sends icon names. Park them under `iconName` so fumadocs leaves them alone,
 * then swap them for Phosphor Duotone SVGs from the `icons` map. Both trees are
 * freshly parsed, so the nodes are mutated in place.
 */
const parkIconNames = (tree: Root): Root =>
  visit(tree, node => {
    if ("icon" in node && typeof node.icon === "string") {
      Object.assign(node, { icon: undefined, iconName: node.icon });
    }
  });

const withIconElements = (tree: Root, icons: DocsPageTreeIcons): Root =>
  visit(tree, node => {
    if ("iconName" in node && typeof node.iconName === "string") {
      Object.assign(node, {
        icon: iconElement(icons[node.iconName]),
        iconName: undefined,
      });
    }
  });

export const useDocsPageTree = (
  pageTree: SerializedPageTree,
  icons: DocsPageTreeIcons,
): Root =>
  React.useMemo(() => {
    const parked = parkIconNames(JSON.parse(pageTree.data) as Root);

    return withIconElements(
      deserializePageTree({ ...pageTree, data: JSON.stringify(parked) }),
      icons,
    );
  }, [pageTree, icons]);
