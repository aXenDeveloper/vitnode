import type { RichTextDocument } from "@vitnode/api/content/rich-text/document";

import {
  type Editor,
  EditorContent,
  type Extensions,
  useEditor,
} from "@tiptap/react";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import {
  EDITOR_UPLOAD_KINDS,
  type EditorUploadKind,
  editorUploadMaxBytes,
} from "@vitnode/api/lib/shared/editor-uploads";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { useEditorConfig } from "@/components/editor-provider";

import { TipTapDragHandle } from "./drag-handle";
import { EditorSkeleton } from "./editor-skeleton";
import { createTipTapExtensions } from "./extension";
import { useCanMention } from "./mention/use-can-mention";
import { QuickAskPopover } from "./quick-ask/quick-ask-popover";
import { editorEmojiItems, toRichTextDocument } from "./rich-text-json";
import { TipTapToolbar } from "./toolbar/tiptap-toolbar";
import { editorUploadKindOf } from "./uploads/flow";
import { ReusableUploadsBar } from "./uploads/reusable-uploads-bar";
import {
  type EditorReusableUpload,
  EditorReusableUploadsContext,
} from "./uploads/reuse";
import {
  type EditorUploadRuntime,
  EditorUploadRuntimeContext,
} from "./uploads/runtime";
import { uploadEditorFile } from "./uploads/upload";
import { useSessionUploadKinds } from "./uploads/use-session-upload-kinds";

/**
 * Options for an editor that accepts uploads. Images are always on; `videos`
 * and `files` add more kinds. `session: "member"` (the default) posts to
 * `/users/files/editor` as the signed-in user and offers only the kinds their
 * roles grant (AdminCP → Roles → **Uploads in editors**). `session: "admin"`
 * posts to `/admin/files/editor` with the AdminCP session and needs the staff
 * permission `files:can_upload`.
 */
export interface EditorUploadsOptions {
  /**
   * The content type the document belongs to, e.g. `blog.post`. One with
   * access rules has its uploads stored privately and served only to readers
   * its rules let in. Leave it out for documents that are not content.
   */
  contentType?: string;
  /**
   * Also accepts PDF, Word, PowerPoint and ZIP files as downloadable
   * attachment cards. Defaults to `false`.
   */
  files?: boolean;
  session?: "admin" | "member";
  /**
   * Also accepts MP4 and WebM videos (up to 20 MB), played in place with the
   * browser's controls. Defaults to `false`.
   */
  videos?: boolean;
}

export type TipTapEditorBaseProps = Omit<
  React.ComponentProps<"div">,
  "defaultValue" | "onChange"
> & {
  disableScroll?: boolean;
  extensions?: Extensions;
  /**
   * Typing `@` offers members to mention, who are notified once the content
   * is published and they can read it. On by default; it only opens for
   * signed-in members whose role may mention. Set `false` for a field whose
   * Content Engine definition has `mentions: false`.
   */
  mentions?: boolean;
  onEditor?: (editor: Editor | null) => void;
  placeholder?: string;
  /**
   * Images and files from other language versions of the same field, offered
   * under **+ Insert → From other languages** so they can be reused without
   * uploading them again. `AutoFormEditor` with `multiLang` fills it in.
   */
  reusableUploads?: EditorReusableUpload[];
  undoRedo?: boolean;
  /**
   * Lets people drop, paste or insert images (and, with `videos` and
   * `files`, videos and attachments). Off by default: an editor without it
   * keeps the uploads a document already has but accepts no new ones.
   * Uploads are stored in `core_files`; `editor.images.remote` in the app
   * config also allows `https://` image addresses.
   */
  uploads?: boolean | EditorUploadsOptions;
};

export type TipTapEditorHtmlProps = TipTapEditorBaseProps & {
  format?: "html";
  onChange?: (value: string) => void;
  value?: string;
};

export type TipTapEditorJsonProps = TipTapEditorBaseProps & {
  format: "json";
  onChange?: (value: RichTextDocument) => void;
  value?: null | RichTextDocument;
};

export type TipTapEditorProps = TipTapEditorHtmlProps | TipTapEditorJsonProps;

const textboxAttributesOf = ({
  describedBy,
  invalid,
  labelledBy,
}: {
  describedBy?: string;
  invalid?: React.AriaAttributes["aria-invalid"];
  labelledBy?: string;
}): Record<string, string> => ({
  ...(labelledBy ? { "aria-labelledby": labelledBy } : {}),
  ...(describedBy ? { "aria-describedby": describedBy } : {}),
  ...(invalid === true || invalid === "true" ? { "aria-invalid": "true" } : {}),
});

// Serializing the whole document on every transaction is the expensive part of
// typing in a long post, so the value is handed up at most this often. Blur,
// the form's submit, Escape and unmount flush it, so nothing typed is lost.
const ON_CHANGE_DELAY_MS = 200;

const NO_REUSABLE_UPLOADS: EditorReusableUpload[] = [];

/**
 * What an editor accepts: the kinds its options ask for that the session may
 * upload, joined with `,` so the runtime memo compares it by value. Staff
 * get every kind (the API checks `files:can_upload`); members get what their
 * roles grant.
 */
const editorUploadKindsOf = (
  options: EditorUploadsOptions,
  sessionKinds: string,
): string => {
  const asked = new Set<EditorUploadKind>([
    "image",
    ...(options.videos ? (["video"] as const) : []),
    ...(options.files ? (["attachment"] as const) : []),
  ]);
  const granted =
    options.session === "admin" ? null : new Set(sessionKinds.split(","));

  return EDITOR_UPLOAD_KINDS.filter(
    kind => asked.has(kind) && (granted === null || granted.has(kind)),
  ).join(",");
};

/** Whether the `@` popup may open, read by the mention extension on each `@`. */
class MentionsSwitch {
  private enabled = false;

  isEnabled(): boolean {
    return this.enabled;
  }

  set(enabled: boolean): void {
    this.enabled = enabled;
  }
}

const EDITOR_CLASS =
  "max-w-full min-h-40 py-4 ps-5 pe-4 text-base focus:outline-none pointer-fine:text-sm";

const subscribeNever = () => () => {};
const getIsHydrated = () => true;
const getIsHydratedOnServer = () => false;

export const TipTapEditor = (props: TipTapEditorProps) => {
  const {
    "aria-describedby": describedBy,
    "aria-labelledby": labelledBy,
    className,
    disableScroll,
    extensions,
    format: _format,
    mentions = true,
    placeholder,
    undoRedo,
    reusableUploads,
    uploads,
    value: _value,
    onChange: _onChange,
    onBlur,
    onEditor,
    onKeyDownCapture,
    ...rest
  } = props;
  const t = useTranslations("core.global.editor");
  const { emojis, images } = useEditorConfig();
  const emojiItems = React.useMemo(() => editorEmojiItems(emojis), [emojis]);
  const placeholderText = placeholder ?? t("placeholder");
  const invalid = rest["aria-invalid"];
  const canMention = useCanMention();
  const mentionsEnabled = mentions && canMention;
  // Read by the extension, so the extension list stays stable when the
  // session or the prop changes.
  const [mentionsSwitch] = React.useState(() => new MentionsSwitch());
  React.useEffect(() => {
    mentionsSwitch.set(mentionsEnabled);
  }, [mentionsEnabled, mentionsSwitch]);

  const uploadOptions: EditorUploadsOptions =
    typeof uploads === "object" ? uploads : {};
  const uploadSession = uploads ? (uploadOptions.session ?? "member") : null;
  const uploadContentType = uploadOptions.contentType;
  const sessionUploadKinds = useSessionUploadKinds();
  const uploadKinds = editorUploadKindsOf(uploadOptions, sessionUploadKinds);
  const allowsRemoteImages = images?.remote === true;
  const uploadRuntime = React.useMemo<EditorUploadRuntime | null>(
    () =>
      uploadSession === null || uploadKinds === ""
        ? null
        : {
            // Safe: `editorUploadKindsOf` joins only `EDITOR_UPLOAD_KINDS`.
            kinds: new Set(uploadKinds.split(",") as EditorUploadKind[]),
            onReject: (rejection, file, detail) => {
              toast.error(t("uploads.errors.title"), {
                description: [
                  t(`uploads.errors.${rejection}`, {
                    name: file.name,
                    size: formatBytes(
                      editorUploadMaxBytes(
                        editorUploadKindOf(file) ?? "attachment",
                      ),
                      0,
                    ),
                  }),
                  detail,
                ]
                  .filter(Boolean)
                  .join(" "),
              });
            },
            remote: allowsRemoteImages,
            upload: async file =>
              await uploadEditorFile(uploadSession, file, {
                contentType: uploadContentType,
              }),
          },
    [allowsRemoteImages, t, uploadContentType, uploadKinds, uploadSession],
  );

  // Stable options keep `useEditor` from calling `setOptions` on every render.
  const allExtensions = React.useMemo(
    () => [
      ...createTipTapExtensions({
        customEmojis: emojis,
        getMentionsEnabled: () => mentionsSwitch.isEnabled(),
        getUploadRuntime: () => uploadRuntime,
        placeholder: placeholderText,
        undoRedo,
      }),
      ...(extensions ?? []),
    ],
    [
      emojis,
      extensions,
      mentionsSwitch,
      placeholderText,
      undoRedo,
      uploadRuntime,
    ],
  );
  const editorProps = React.useMemo(
    () => ({
      attributes: {
        class: EDITOR_CLASS,
        role: "textbox",
        "aria-multiline": "true",
        ...textboxAttributesOf({ describedBy, invalid, labelledBy }),
      },
    }),
    [describedBy, invalid, labelledBy],
  );
  // The editor only reads its content when it is created; later values are
  // its own output echoed back, so they must not count as an option change.
  const [initialContent] = React.useState(() =>
    props.format === "json" ? (props.value ?? null) : (props.value ?? ""),
  );

  const pendingChangeRef = React.useRef<(() => void) | null>(null);
  const changeTimerRef = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const flushChange = React.useCallback(() => {
    clearTimeout(changeTimerRef.current);
    const pending = pendingChangeRef.current;
    pendingChangeRef.current = null;
    pending?.();
  }, []);

  // Mounted after hydration (a reply form opening), the editor is created in
  // this render, so it appears at full size in the first commit instead of
  // swapping in for the skeleton while an opening animation runs.
  const isHydrated = React.useSyncExternalStore(
    subscribeNever,
    getIsHydrated,
    getIsHydratedOnServer,
  );
  const editor = useEditor({
    extensions: allExtensions,
    editorProps,
    content: initialContent,
    immediatelyRender: isHydrated,
    onUpdate: ({ editor: currentEditor }) => {
      // Captures this render's `onChange`, so a flush on unmount still writes
      // to the field (or language) the text was typed into.
      pendingChangeRef.current =
        props.format === "json"
          ? () => {
              props.onChange?.(
                toRichTextDocument(currentEditor.getJSON(), emojiItems),
              );
            }
          : () => {
              props.onChange?.(currentEditor.getHTML());
            };
      clearTimeout(changeTimerRef.current);
      changeTimerRef.current = setTimeout(flushChange, ON_CHANGE_DELAY_MS);
    },
  });

  React.useEffect(() => flushChange, [flushChange]);

  React.useEffect(() => {
    if (!editor) return;
    let form: HTMLFormElement | null = null;

    // Capture on the form itself runs before React's delegated `onSubmit`,
    // so a Mod+Enter submit straight from the editor sends the latest text.
    // The view can be missing here (re-shown after being hidden, before
    // `EditorContent` mounts it again), so attach on every mount.
    const attach = () => {
      form?.removeEventListener("submit", flushChange, true);
      form = editor.view.dom.closest("form");
      form?.addEventListener("submit", flushChange, true);
    };

    // `isDestroyed` is true while the editor has no view.
    if (!editor.isDestroyed) attach();
    editor.on("mount", attach);

    return () => {
      editor.off("mount", attach);
      form?.removeEventListener("submit", flushChange, true);
    };
  }, [editor, flushChange]);

  const announceEditor = React.useEffectEvent((next: Editor | null) => {
    onEditor?.(next);
  });
  React.useEffect(() => {
    if (!editor) return;
    announceEditor(editor);

    return () => {
      announceEditor(null);
    };
  }, [editor]);

  if (!editor) return <EditorSkeleton className={className} />;

  return (
    <div
      className={cn(
        "bg-card focus-within:border-ring focus-within:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 ease-fluid relative w-full rounded-md border shadow-xs transition-[border-color,box-shadow] duration-150 focus-within:ring-3 aria-invalid:ring-3 motion-reduce:transition-none",
        { "max-h-80 overflow-hidden overflow-y-auto": !disableScroll },
        className,
      )}
      onBlur={event => {
        flushChange();
        onBlur?.(event);
      }}
      onKeyDownCapture={event => {
        // A dialog closes on Escape: hand the text up first so its
        // unsaved-changes guard sees it.
        if (event.key === "Escape") flushChange();
        onKeyDownCapture?.(event);
      }}
      {...rest}
    >
      <EditorUploadRuntimeContext value={uploadRuntime}>
        <EditorReusableUploadsContext
          value={reusableUploads ?? NO_REUSABLE_UPLOADS}
        >
          <TipTapToolbar editor={editor} />
          <ReusableUploadsBar editor={editor} />
          <TipTapDragHandle editor={editor} />
          <QuickAskPopover editor={editor} />
          <EditorContent
            className="w-full min-w-full cursor-text"
            editor={editor}
          />
        </EditorReusableUploadsContext>
      </EditorUploadRuntimeContext>
    </div>
  );
};
