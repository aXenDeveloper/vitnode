import type { RichTextDocument } from "@vitnode/api/content/rich-text/document";

import { cn } from "cn";
import React from "react";

import type { default as ChatEditorComponent } from "./editor";
import type { EditorEvents, EditorHandle } from "./editor";
import type { MentionSource } from "./use-mentionable";

import { bodyToText, textToBody, typedToBody } from "./body";

type ChatEditor = typeof ChatEditorComponent;

let LoadedEditor: ChatEditor | null = null;
let loading: null | Promise<void> = null;

const loadEditor = async (): Promise<void> => {
  loading ??= import("./editor").then(
    loaded => {
      LoadedEditor = loaded.default;
    },
    () => {
      // The plain field keeps working; the next focus tries again.
      loading = null;
    },
  );
  await loading;
};

export interface ComposerInputProps extends EditorEvents {
  autoFocus: boolean;
  describedBy?: string;
  hasTouchKeyboard: boolean;
  initialBody: null | RichTextDocument;
  label: string;
  mentionAllLabel: string;
  mentions: MentionSource;
  placeholder: string;
  ref: React.Ref<EditorHandle>;
  /** Also loads the rich field, which has the buttons. */
  showsToolbar: boolean;
}

const isPlain = (body: null | RichTextDocument): boolean =>
  (body?.content ?? []).every(
    node =>
      node.type === "paragraph" &&
      (node.content ?? []).every(
        child => child.type === "text" && !child.marks?.length,
      ),
  );

/**
 * What a member writes in. It starts as a plain text field of the same size and
 * turns into the rich one when it is first used, taking the text and focus
 * along. Without the rich one, plain text can still be written and sent.
 */
export const ComposerInput = ({
  autoFocus,
  describedBy,
  hasTouchKeyboard,
  initialBody,
  ref,
  showsToolbar,
  ...props
}: ComposerInputProps) => {
  const { label, onArrowUp, onBlur, onChange, onEscape, onFiles, onSubmit } =
    props;
  const editorRef = React.useRef<EditorHandle>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = React.useState(initialBody);
  /** The body as sent: what was typed here, with its Markdown applied. */
  const [typed, setTyped] = React.useState<null | RichTextDocument>(null);
  const [isComposing, setIsComposing] = React.useState(false);
  // Focus in the plain field moves on to the rich one; a formatted draft needs it at once.
  const [isWanted, setIsWanted] = React.useState(
    autoFocus || !isPlain(initialBody),
  );
  const [, refresh] = React.useReducer((count: number) => count + 1, 0);
  const [hadFocus, setHadFocus] = React.useState(autoFocus);
  const isLoading = isWanted || showsToolbar;

  React.useEffect(() => {
    if (!isLoading || LoadedEditor) return;
    let isCurrent = true;
    void loadEditor().then(() => {
      if (isCurrent) refresh();
    });

    return () => {
      isCurrent = false;
    };
  }, [isLoading]);

  const type = (text: string) => {
    // Spaces alone are kept on screen, though there is nothing to send yet.
    const plain: null | RichTextDocument =
      text === ""
        ? null
        : (textToBody(text) ?? {
            content: [{ content: [{ text, type: "text" }], type: "paragraph" }],
            type: "doc",
          });
    const next = typedToBody(text) ?? plain;
    setBody(plain);
    setTyped(next);
    onChange(next);
  };

  React.useImperativeHandle(ref, () => ({
    focus: () => {
      if (editorRef.current) editorRef.current.focus();
      else textareaRef.current?.focus({ preventScroll: true });
    },
    insertText: text => {
      if (editorRef.current) {
        editorRef.current.insertText(text);

        return;
      }
      type(`${bodyToText(body)}${text}`);
    },
    setBody: next => {
      setBody(next);
      setTyped(null);
      if (next && !isPlain(next)) setIsWanted(true);
      editorRef.current?.setBody(next);
    },
  }));

  const Editor = isLoading && !isComposing ? LoadedEditor : null;
  if (Editor) {
    return (
      <Editor
        {...props}
        autoFocus={hadFocus}
        hasTouchKeyboard={hasTouchKeyboard}
        initialBody={typed ?? body}
        ref={editorRef}
        showsToolbar={showsToolbar}
      />
    );
  }

  return (
    <textarea
      aria-describedby={describedBy}
      aria-label={label}
      autoFocus={autoFocus}
      className={cn(
        "placeholder:text-muted-foreground block field-sizing-content max-h-40 min-h-9 w-full resize-none overscroll-contain bg-transparent px-3 py-2 text-base leading-5 wrap-anywhere outline-none pointer-fine:text-sm pointer-fine:leading-5",
      )}
      data-slot="input-group-control"
      enterKeyHint={hasTouchKeyboard ? "enter" : "send"}
      onBlur={() => {
        setHadFocus(false);
        onBlur();
      }}
      onChange={event => {
        type(event.target.value);
      }}
      onCompositionEnd={() => {
        setIsComposing(false);
      }}
      onCompositionStart={() => {
        setIsComposing(true);
      }}
      onFocus={() => {
        setHadFocus(true);
        setIsWanted(true);
      }}
      onKeyDown={event => {
        // 229 is what a key sends while an input method still composes it.
        // oxlint-disable-next-line typescript/no-deprecated -- Safari has no other sign of it.
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        const isHandled =
          event.key === "Enter" && !event.shiftKey && !hasTouchKeyboard
            ? (onSubmit(), true)
            : event.key === "Escape"
              ? onEscape()
              : event.key === "ArrowUp" && !body
                ? onArrowUp()
                : false;
        if (isHandled) event.preventDefault();
      }}
      onPaste={event => {
        const files = [...event.clipboardData.files];
        if (
          files.length === 0 ||
          event.clipboardData.types.includes("text/html")
        ) {
          return;
        }
        event.preventDefault();
        onFiles(files);
      }}
      onPointerEnter={() => {
        void loadEditor();
      }}
      placeholder={props.placeholder}
      ref={textareaRef}
      rows={1}
      value={bodyToText(body)}
    />
  );
};
