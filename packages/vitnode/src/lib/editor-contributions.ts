import type { Editor, Extensions } from "@tiptap/react";
import type { ComponentType } from "react";

import type {
  RichTextMarkRenderer,
  RichTextNodeRenderer,
} from "@/components/rich-text/rich-text-content";

/** Code stays in the frontend plugin. Never load executable settings from the API. */
export interface EditorContribution {
  id: string;
  extensions?: () => Extensions;
  action?: ComponentType<{ editor: Editor }>;
  marks?: Record<string, RichTextMarkRenderer>;
  nodes?: Record<string, RichTextNodeRenderer>;
}

export const collectEditorContributions = (
  plugins: readonly { editorContributions?: readonly EditorContribution[] }[],
  local: readonly EditorContribution[] = [],
) => {
  const all = [
    ...plugins.flatMap(plugin => plugin.editorContributions ?? []),
    ...local,
  ];
  const ids = new Set<string>();
  const marks = new Set<string>();
  const nodes = new Set<string>();
  const claim = (keys: Set<string>, name: string) => {
    if (
      !/^[a-zA-Z][\w.-]{0,95}$/.test(name) ||
      keys.has(name) ||
      name === "constructor" ||
      name === "prototype"
    ) {
      throw new Error(`Invalid or duplicate editor registration: ${name}`);
    }
    keys.add(name);
  };
  for (const contribution of all) {
    claim(ids, contribution.id);
    for (const name of Object.keys(contribution.marks ?? {}))
      claim(marks, name);
    for (const name of Object.keys(contribution.nodes ?? {}))
      claim(nodes, name);
  }

  return all;
};
