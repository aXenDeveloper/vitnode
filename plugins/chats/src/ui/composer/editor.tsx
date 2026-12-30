import type { RichTextDocument } from "@vitnode/api/content/rich-text/document";

import { CodeBlock } from "@tiptap/extension-code-block";
import { Placeholder } from "@tiptap/extensions";
import {
  type Editor,
  EditorContent,
  type Extensions,
  useEditor,
} from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { cn } from "cn";
import React from "react";

import { toEditableBody } from "./body";
import { emojiShortcutKey, EmojiShortcut } from "./emoji-shortcut";
import { FormatToolbar } from "./format-toolbar";
import { ChatMention, MentionAllNode, mentionKey } from "./mention";
import { SpoilerMark } from "./spoiler-mark";
import { type MentionSource, MentionSourceContext } from "./use-mentionable";

export interface EditorHandle {
  focus: () => void;
  insertText: (text: string) => void;
  /** Replaces everything written; `null` empties the field. */
  setBody: (body: null | RichTextDocument) => void;
}

export interface EditorEvents {
  /** Up on an empty field. Return `true` when it did something. */
  onArrowUp: () => boolean;
  onBlur: () => void;
  onChange: (body: null | RichTextDocument) => void;
  /** Escape with no popup open. Return `true` when it did something. */
  onEscape: () => boolean;
  onFiles: (files: File[]) => void;
  onSubmit: () => void;
}

export interface ChatEditorProps extends EditorEvents {
  autoFocus: boolean;
  /** Return writes a new line; the send button sends. For touch keyboards. */
  hasTouchKeyboard: boolean;
  initialBody: null | RichTextDocument;
  label: string;
  mentionAllLabel: string;
  mentions: MentionSource;
  placeholder: string;
  ref: React.Ref<EditorHandle>;
  showsToolbar: boolean;
}

// `.tiptap` carries article spacing for the site's editor, so each value here
// has to win over it.
const CONTENT_CLASS =
  "[&_.tiptap]:max-h-40 [&_.tiptap]:min-h-9 [&_.tiptap]:overflow-y-auto [&_.tiptap]:overscroll-contain [&_.tiptap]:px-3 [&_.tiptap]:py-2 [&_.tiptap]:text-base [&_.tiptap]:leading-5 [&_.tiptap]:wrap-anywhere [&_.tiptap]:outline-none pointer-fine:[&_.tiptap]:text-sm pointer-fine:[&_.tiptap]:leading-5 [&_.tiptap_p]:mt-0! [&_.tiptap_p]:leading-5! [&_.tiptap_:is(ul,ol)]:my-1! [&_.tiptap_:is(ul,ol)]:ms-0! [&_.tiptap_:is(ul,ol)]:ps-5 [&_.tiptap_ol]:list-decimal [&_.tiptap_ul]:list-disc [&_.tiptap_li]:mt-0! [&_.tiptap_blockquote]:my-1! [&_.tiptap_blockquote]:border-s-2! [&_.tiptap_blockquote]:ps-2.5! [&_.tiptap_blockquote]:not-italic! [&_.tiptap_pre]:my-1! [&_.tiptap_pre]:p-2! [&_.tiptap_pre]:text-xs! [&_.tiptap_.is-empty]:before:pointer-events-none [&_.tiptap_.is-empty]:before:float-start [&_.tiptap_.is-empty]:before:h-0 [&_.tiptap_.is-empty]:before:text-muted-foreground [&_.tiptap_.is-empty]:before:content-[attr(data-placeholder)]";

const createExtensions = (
  placeholder: string,
  mentionAllLabel: string,
): Extensions => [
  StarterKit.configure({
    codeBlock: false,
    dropcursor: false,
    gapcursor: false,
    heading: false,
    horizontalRule: false,
    link: {
      autolink: true,
      defaultProtocol: "https",
      openOnClick: false,
      protocols: ["mailto"],
    },
    trailingNode: false,
  }),
  CodeBlock.configure({ enableTabIndentation: true, tabSize: 2 }),
  SpoilerMark,
  ChatMention,
  MentionAllNode.configure({ label: mentionAllLabel }),
  EmojiShortcut,
  Placeholder.configure({ placeholder }),
];

const toDocument = (editor: Editor): null | RichTextDocument =>
  editor.isEmpty ? null : (editor.getJSON() as RichTextDocument);

/** A line break that also continues lists and quotes, and ends them on an empty line. */
const insertLine = (editor: Editor) =>
  editor.commands.first(({ commands }) => [
    () => commands.newlineInCode(),
    () => commands.splitListItem("listItem"),
    () => commands.liftEmptyBlock(),
    () => commands.splitBlock(),
  ]);

const isPopupOpen = (editor: Editor): boolean =>
  [mentionKey, emojiShortcutKey].some(
    key =>
      (key.getState(editor.state) as undefined | { active: boolean })?.active,
  );

/** The rich field of the composer: a chunk of its own, loaded on first focus. */
const ChatEditor = ({
  autoFocus,
  hasTouchKeyboard,
  initialBody,
  label,
  mentionAllLabel,
  mentions,
  onArrowUp,
  onBlur,
  onChange,
  onEscape,
  onFiles,
  onSubmit,
  placeholder,
  ref,
  showsToolbar,
}: ChatEditorProps) => {
  // The editor keeps the handlers it was created with, so they read the latest ones here.
  const events = React.useRef<EditorEvents>(null);
  React.useLayoutEffect(() => {
    events.current = {
      onArrowUp,
      onBlur,
      onChange,
      onEscape,
      onFiles,
      onSubmit,
    };
  });
  const editorRef = React.useRef<Editor | null>(null);

  const editor = useEditor({
    autofocus: false,
    content: initialBody ? toEditableBody(initialBody) : undefined,
    editorProps: {
      attributes: {
        "aria-label": label,
        "aria-multiline": "true",
        enterkeyhint: hasTouchKeyboard ? "enter" : "send",
        "data-slot": "input-group-control",
        role: "textbox",
      },
      handleDrop: (_view, event) => {
        const files = [...(event.dataTransfer?.files ?? [])];
        if (files.length === 0) return false;
        event.preventDefault();
        events.current?.onFiles(files);

        return true;
      },
      handleDOMEvents: {
        keydown: (_view, event) => {
          const current = editorRef.current;
          if (
            event.key !== "Escape" ||
            event.isComposing ||
            !current ||
            isPopupOpen(current)
          ) {
            return false;
          }
          // ProseMirror prevents every Escape it sees, and then no parent could fold the window.
          if (events.current?.onEscape()) event.preventDefault();

          return true;
        },
      },
      handleKeyDown: (view, event) => {
        const current = editorRef.current;
        // 229 is what a key sends while an input method still composes it.
        if (!current || view.composing || event.isComposing) return false;
        // oxlint-disable-next-line typescript/no-deprecated -- Safari has no other sign of it.
        if (event.keyCode === 229) return false;

        if (event.key === "Enter") {
          // An option is marked in the mention or emoji popup: Enter picks it.
          if (view.dom.hasAttribute("aria-activedescendant")) return false;
          if (event.metaKey || event.ctrlKey) {
            events.current?.onSubmit();

            return true;
          }
          if (
            event.shiftKey ||
            hasTouchKeyboard ||
            current.isActive("codeBlock")
          ) {
            return insertLine(current);
          }
          events.current?.onSubmit();

          return true;
        }
        if (event.key === "ArrowUp" && current.isEmpty) {
          return events.current?.onArrowUp() ?? false;
        }

        return false;
      },
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files ?? [])];
        // A copied table or page brings a picture of itself next to its text.
        const hasText = event.clipboardData?.types.includes("text/html");
        if (files.length === 0 || hasText) return false;
        events.current?.onFiles(files);

        return true;
      },
    },
    extensions: createExtensions(placeholder, mentionAllLabel),
    immediatelyRender: true,
    onBlur: () => events.current?.onBlur(),
    onUpdate: ({ editor: current }) =>
      events.current?.onChange(toDocument(current)),
    shouldRerenderOnTransaction: false,
  });
  React.useLayoutEffect(() => {
    editorRef.current = editor;
  }, [editor]);
  // In the same step as the plain field goes away, so a key pressed meanwhile
  // is not lost. The editor's own autofocus waits for the next frame.
  const [isFocusedFirst] = React.useState(autoFocus);
  React.useLayoutEffect(() => {
    if (!isFocusedFirst) return;
    editor.commands.setTextSelection(editor.state.doc.content.size);
    editor.view.focus();
  }, [editor, isFocusedFirst]);

  React.useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        editor.commands.focus("end");
      },
      insertText: text => {
        editor.chain().focus().insertContent({ text, type: "text" }).run();
      },
      setBody: body => {
        editor.commands.setContent(body ? toEditableBody(body) : null, {
          emitUpdate: false,
        });
      },
    }),
    [editor],
  );

  return (
    <MentionSourceContext value={mentions}>
      <div
        className="ease-fluid grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 data-open:grid-rows-[1fr] motion-reduce:transition-none"
        data-open={showsToolbar ? "" : undefined}
        inert={!showsToolbar}
      >
        <div className="min-h-0 overflow-hidden">
          <FormatToolbar editor={editor} />
        </div>
      </div>
      <EditorContent className={cn("min-w-0", CONTENT_CLASS)} editor={editor} />
    </MentionSourceContext>
  );
};

export default ChatEditor;
