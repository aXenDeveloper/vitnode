import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

import { CodeBlock } from "@tiptap/extension-code-block";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { sanitizeRichTextCodeFilename } from "@vitnode/api/content/rich-text/elements";

import {
  CODE_TOKEN_CLASSES,
  type CodeToken,
  tokenizeCode,
} from "@/components/ui/code-block-utils";

import { EditorCodeBlockNodeView } from "./code-block-node-view";
import { detectCodeLanguage } from "./detect-language";

// ProseMirror keeps the node object of every block an edit didn't touch, so
// typing colors only the block that changed.
const tokensByNode = new WeakMap<ProseMirrorNode, CodeToken[]>();

const tokensOf = (node: ProseMirrorNode): CodeToken[] => {
  const known = tokensByNode.get(node);
  if (known) return known;

  const language =
    typeof node.attrs.language === "string" ? node.attrs.language : null;
  const lines = node.textContent.split("\n");
  let offset = 0;
  const tokens = tokenizeCode(lines, language).flatMap((line, index) => {
    const start = offset;
    offset += lines[index].length + 1;

    return line.map(token => ({
      ...token,
      end: start + token.end,
      start: start + token.start,
    }));
  });
  tokensByNode.set(node, tokens);

  return tokens;
};

const codeBlocksOf = (doc: ProseMirrorNode, name: string) => {
  const blocks: { node: ProseMirrorNode; pos: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === name) blocks.push({ node, pos });

    return !node.isTextblock;
  });

  return blocks;
};

const colorCode = (doc: ProseMirrorNode, name: string): DecorationSet =>
  DecorationSet.create(
    doc,
    codeBlocksOf(doc, name).flatMap(({ node, pos }) =>
      tokensOf(node).map(({ end, kind, start }) =>
        Decoration.inline(pos + 1 + start, pos + 1 + end, {
          class: CODE_TOKEN_CLASSES[kind],
        }),
      ),
    ),
  );

/**
 * A snippet that looks like `CodeBlock` while it is written: the same frame,
 * syntax colors and copy button. The header sets the language, the file name
 * and line numbers. Until someone picks a language, the file name or the code
 * decides it.
 */
export const EditorCodeBlock = CodeBlock.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      filename: {
        default: null,
        parseHTML: element =>
          sanitizeRichTextCodeFilename(element.getAttribute("data-filename")),
        renderHTML: attributes => {
          const filename = sanitizeRichTextCodeFilename(attributes.filename);

          return filename === null ? {} : { "data-filename": filename };
        },
      },
      // The language came from the file name or the code, so later edits may
      // change it.
      languageDetected: {
        default: false,
        rendered: false,
      },
      lineNumbers: {
        default: true,
        parseHTML: element =>
          element.getAttribute("data-line-numbers") !== "false",
        renderHTML: attributes =>
          attributes.lineNumbers === false
            ? { "data-line-numbers": "false" }
            : {},
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(EditorCodeBlockNodeView, {
      contentDOMElementTag: "code",
    });
  },
  addProseMirrorPlugins() {
    const { name } = this;
    const key = new PluginKey<DecorationSet>("editorCodeBlockColors");

    return [
      ...(this.parent?.() ?? []),
      new Plugin<DecorationSet>({
        key,
        props: {
          decorations: state => key.getState(state),
        },
        state: {
          apply: (transaction, colors) =>
            transaction.docChanged ? colorCode(transaction.doc, name) : colors,
          init: (_config, state) => colorCode(state.doc, name),
        },
      }),
      new Plugin({
        key: new PluginKey("editorCodeBlockLanguage"),
        appendTransaction: (transactions, oldState, state) => {
          // A co-author's editor detects the language of what they type. Those
          // changes carry the Yjs sync plugin's key.
          if (!transactions.some(tr => tr.docChanged && !tr.getMeta("y-sync$")))
            return null;

          const blocks = codeBlocksOf(state.doc, name);
          if (blocks.length === 0) return null;

          const untouched = new Set(
            codeBlocksOf(oldState.doc, name).map(block => block.node),
          );
          const { tr } = state;
          for (const { node, pos } of blocks) {
            const { filename, language, languageDetected } = node.attrs;
            const isPicked = language !== null && languageDetected !== true;
            if (isPicked || untouched.has(node)) continue;

            const detected = detectCodeLanguage({
              code: node.textContent,
              current: typeof language === "string" ? language : null,
              filename: typeof filename === "string" ? filename : "",
            });
            if (detected === language) continue;

            tr.setNodeAttribute(pos, "language", detected);
            tr.setNodeAttribute(pos, "languageDetected", detected !== null);
          }

          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
}).configure({ enableTabIndentation: true, tabSize: 2 });
