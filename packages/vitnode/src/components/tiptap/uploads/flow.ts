import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/react";

import { NodeSelection, Selection } from "@tiptap/pm/state";
import {
  EDITOR_IMAGE_MAX_ALT_LENGTH,
  editorAttachmentMimeTypeFor,
  type EditorUploadKind,
  editorUploadMaxBytes,
  type EditorUploadResult,
  isEditorAttachment,
  isEditorImageMimeType,
  isEditorVideoMimeType,
  isRemoteEditorImageUrl,
} from "@vitnode/api/lib/shared/editor-uploads";

import type { EditorUploadRuntime } from "./runtime";

import {
  EditorFileTooLargeError,
  EditorStorageFullError,
  EditorUploadRefusedError,
} from "./upload";

export const EDITOR_IMAGE_NODE = "image";

export const EDITOR_ATTACHMENT_NODE = "attachment";

export const EDITOR_VIDEO_NODE = "video";

export const EDITOR_UPLOAD_NODES: ReadonlySet<string> = new Set([
  EDITOR_ATTACHMENT_NODE,
  EDITOR_IMAGE_NODE,
  EDITOR_VIDEO_NODE,
]);

/** The upload kind each upload node holds. */
export const EDITOR_UPLOAD_NODE_KINDS: Readonly<
  Record<string, EditorUploadKind>
> = {
  [EDITOR_ATTACHMENT_NODE]: "attachment",
  [EDITOR_IMAGE_NODE]: "image",
  [EDITOR_VIDEO_NODE]: "video",
};

const previews = new Map<string, string>();
const finished = new Map<string, EditorUploadResult>();
const uploading = new Set<string>();

export const editorUploadPreview = (uploadId: null | string): null | string =>
  uploadId === null ? null : (previews.get(uploadId) ?? null);

export const finishedEditorUpload = (
  uploadId: null | string,
): EditorUploadResult | null =>
  uploadId === null ? null : (finished.get(uploadId) ?? null);

export const hasFinishedEditorUploads = (): boolean => finished.size > 0;

/** Whether `doc` still shows a file that is uploading, so it has no `src` to save. */
export const hasPendingEditorUploads = (doc: ProseMirrorNode): boolean => {
  if (uploading.size === 0) return false;

  let pending = false;
  doc.descendants(node => {
    pending ||= uploading.has(String(node.attrs.uploadId));

    return !pending;
  });

  return pending;
};

export const uploadedNodeAttrs = (
  result: EditorUploadResult,
): Record<string, null | number | string> =>
  result.kind === "image"
    ? {
        fileId: result.id,
        naturalHeight: result.height,
        naturalWidth: result.width,
        src: result.url,
        uploadId: null,
      }
    : {
        fileId: result.id,
        mimeType: result.mimeType,
        name: result.name,
        size: result.size,
        src: result.url,
        uploadId: null,
        ...(result.kind === "video"
          ? { naturalHeight: result.height, naturalWidth: result.width }
          : {}),
      };

const VIDEO_SIZE_TIMEOUT_MS = 10_000;

const positiveSize = (value: number): null | number =>
  Number.isFinite(value) && value > 0 ? Math.round(value) : null;

/**
 * The pixel size of a local video file, read from its metadata in the
 * browser; `null` when the browser cannot read it (an unsupported codec) or
 * takes too long. Never rejects.
 */
const readVideoSize = async (
  file: File,
): Promise<null | { height: number; width: number }> =>
  new Promise(resolve => {
    // Every path ends in `finish`, which revokes it.
    // react-doctor-disable-next-line react-doctor/no-create-object-url-without-revoke
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const finish = (size: null | { height: number; width: number }) => {
      clearTimeout(timeout);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(size);
    };
    const timeout = setTimeout(() => {
      finish(null);
    }, VIDEO_SIZE_TIMEOUT_MS);

    video.preload = "metadata";
    video.muted = true;
    video.addEventListener(
      "loadedmetadata",
      () => {
        const width = positiveSize(video.videoWidth);
        const height = positiveSize(video.videoHeight);
        finish(width === null || height === null ? null : { height, width });
      },
      { once: true },
    );
    video.addEventListener(
      "error",
      () => {
        finish(null);
      },
      { once: true },
    );
    video.src = url;
  });

/** Uploads `file`; for a video, also reads its size so the player can reserve it. */
const uploadWithSize = async (
  runtime: EditorUploadRuntime,
  file: File,
): Promise<EditorUploadResult> => {
  if (!isEditorVideoMimeType(file.type)) return runtime.upload(file);

  const [result, size] = await Promise.all([
    runtime.upload(file),
    readVideoSize(file),
  ]);

  return size === null || result.kind !== "video"
    ? result
    : { ...result, height: size.height, width: size.width };
};

/** The kind a picked, dropped or pasted file would be uploaded as. */
export const editorUploadKindOf = (file: File): EditorUploadKind | null => {
  if (isEditorImageMimeType(file.type)) return "image";
  if (isEditorVideoMimeType(file.type)) return "video";
  if (isEditorAttachment(file) || editorAttachmentMimeTypeFor(file.name)) {
    return "attachment";
  }

  return null;
};

const findUploadPos = (
  doc: ProseMirrorNode,
  uploadId: string,
): null | number => {
  let found: null | number = null;
  doc.descendants((node, pos) => {
    if (found !== null) return false;
    if (
      EDITOR_UPLOAD_NODES.has(node.type.name) &&
      node.attrs.uploadId === uploadId
    ) {
      found = pos;
    }

    return true;
  });

  return found;
};

const settleUpload = (
  editor: Editor,
  uploadId: string,
  attrs: null | Record<string, null | number | string>,
) => {
  if (editor.isDestroyed) return;

  const pos = findUploadPos(editor.state.doc, uploadId);
  if (pos === null) return;

  const node = editor.state.doc.nodeAt(pos);
  if (!node) return;

  const tr =
    attrs === null
      ? editor.state.tr.delete(pos, pos + node.nodeSize)
      : editor.state.tr.setNodeMarkup(pos, undefined, {
          ...node.attrs,
          ...attrs,
        });

  editor.view.dispatch(tr.setMeta("addToHistory", false));
};

interface PreparedFile {
  file: File;
  kind: EditorUploadKind;
}

const prepareFile = (
  runtime: EditorUploadRuntime,
  file: File,
): null | PreparedFile => {
  const kind = editorUploadKindOf(file);
  if (kind === null || !runtime.kinds.has(kind)) {
    runtime.onReject("type", file);

    return null;
  }
  if (file.size > editorUploadMaxBytes(kind)) {
    runtime.onReject("too_large", file);

    return null;
  }
  if (kind !== "attachment") return { file, kind };

  // Browsers leave the type of some Office files empty or vague: the
  // extension decides it, so the server checks the bytes against that.
  const mimeType = isEditorAttachment(file)
    ? file.type
    : (editorAttachmentMimeTypeFor(file.name) ?? file.type);

  return {
    file:
      mimeType === file.type
        ? file
        : new File([file], file.name, { type: mimeType }),
    kind,
  };
};

const startUpload = (
  editor: Editor,
  runtime: EditorUploadRuntime,
  {
    file,
    onFailure,
    uploadId,
  }: {
    file: File;
    onFailure: null | Record<string, null>;
    uploadId: string;
  },
) => {
  uploadWithSize(runtime, file)
    .then(result => {
      finished.set(uploadId, result);
      uploading.delete(uploadId);
      settleUpload(editor, uploadId, uploadedNodeAttrs(result));
    })
    .catch((error: unknown) => {
      if (error instanceof EditorStorageFullError) {
        runtime.onReject("storage_full", file);
      } else if (error instanceof EditorFileTooLargeError) {
        runtime.onReject("too_large", file, { maxBytes: error.limit });
      } else {
        runtime.onReject("upload", file, {
          detail:
            error instanceof EditorUploadRefusedError
              ? error.message
              : undefined,
        });
      }
      uploading.delete(uploadId);
      settleUpload(editor, uploadId, onFailure);
    })
    .finally(() => {
      const preview = previews.get(uploadId);
      previews.delete(uploadId);
      if (preview) URL.revokeObjectURL(preview);
    });
};

const moveCaretPastSelectedNode = (editor: Editor) => {
  const { selection } = editor.state;
  if (!(selection instanceof NodeSelection)) return;

  const after = Selection.near(editor.state.doc.resolve(selection.to), 1);
  editor.view.dispatch(editor.state.tr.setSelection(after));
};

const alignmentAt = (editor: Editor, pos?: number): null | string => {
  const $pos =
    pos === undefined
      ? editor.state.selection.$from
      : editor.state.doc.resolve(Math.min(pos, editor.state.doc.content.size));
  const textAlign: unknown = $pos.parent.attrs.textAlign;

  return typeof textAlign === "string" ? textAlign : null;
};

const nodeFor = (
  { file, kind }: PreparedFile,
  uploadId: string,
  textAlign: null | string,
) => {
  if (kind === "image") {
    return { attrs: { textAlign, uploadId }, type: EDITOR_IMAGE_NODE };
  }

  const attrs = {
    mimeType: file.type,
    name: file.name,
    size: file.size,
    uploadId,
  };

  return kind === "video"
    ? { attrs: { ...attrs, textAlign }, type: EDITOR_VIDEO_NODE }
    : { attrs, type: EDITOR_ATTACHMENT_NODE };
};

/**
 * Inserts a placeholder for each accepted file at `pos` (the selection when
 * omitted): an image node for images, a player for videos, an attachment card
 * for documents and archives. Uploads run in parallel; a failed one removes
 * its placeholder and reports through the runtime.
 */
export const insertEditorFiles = (
  editor: Editor,
  runtime: EditorUploadRuntime,
  files: File[],
  pos?: number,
): void => {
  const uploads = files.flatMap(file => {
    const prepared = prepareFile(runtime, file);
    if (!prepared) return [];

    const uploadId = crypto.randomUUID();
    uploading.add(uploadId);
    if (prepared.kind !== "attachment") {
      previews.set(uploadId, URL.createObjectURL(prepared.file));
    }

    return [{ prepared, uploadId }];
  });
  if (uploads.length === 0) return;

  const textAlign = alignmentAt(editor, pos);
  const content = uploads.map(({ prepared, uploadId }) =>
    nodeFor(prepared, uploadId, textAlign),
  );
  const chain = editor.chain().focus();
  if (pos === undefined) chain.insertContent(content).run();
  else chain.insertContentAt(pos, content).run();
  moveCaretPastSelectedNode(editor);

  for (const { prepared, uploadId } of uploads) {
    startUpload(editor, runtime, {
      file: prepared.file,
      onFailure: null,
      uploadId,
    });
  }
};

/** Uploads `file` and swaps it into the image at `pos`, keeping its settings. */
export const replaceEditorImageFile = (
  editor: Editor,
  runtime: EditorUploadRuntime,
  { file, pos }: { file: File; pos: number },
): void => {
  const node = editor.state.doc.nodeAt(pos);
  if (node?.type.name !== EDITOR_IMAGE_NODE) return;

  const prepared = prepareFile(runtime, file);
  if (prepared?.kind !== "image") {
    if (prepared) runtime.onReject("type", file);

    return;
  }

  const uploadId = crypto.randomUUID();
  uploading.add(uploadId);
  previews.set(uploadId, URL.createObjectURL(file));
  editor.view.dispatch(
    editor.state.tr.setNodeMarkup(pos, undefined, {
      ...node.attrs,
      uploadId,
    }),
  );

  startUpload(editor, runtime, {
    file,
    onFailure: { uploadId: null },
    uploadId,
  });
};

/**
 * Inserts images and files that already live in `core_files` (or at an
 * `https://` address) without uploading anything, e.g. the ones another
 * language version of the document uses.
 */
export const insertReusedEditorUploads = (
  editor: Editor,
  uploads: { attrs: Record<string, unknown>; type: string }[],
): void => {
  if (uploads.length === 0) return;

  const textAlign = alignmentAt(editor);
  editor
    .chain()
    .focus()
    .insertContent(
      uploads.map(({ attrs, type }) => ({
        attrs:
          type === EDITOR_ATTACHMENT_NODE
            ? { ...attrs, uploadId: null }
            : { ...attrs, textAlign, uploadId: null },
        type,
      })),
    )
    .run();
  moveCaretPastSelectedNode(editor);
};

/** Inserts an image by its `https://` address. */
export const insertRemoteEditorImage = (
  editor: Editor,
  { alt, src }: { alt: string; src: string },
): boolean => {
  if (!isRemoteEditorImageUrl(src)) return false;

  const inserted = editor
    .chain()
    .focus()
    .insertContent({
      attrs: {
        alt: alt.slice(0, EDITOR_IMAGE_MAX_ALT_LENGTH),
        src,
        textAlign: alignmentAt(editor),
      },
      type: EDITOR_IMAGE_NODE,
    })
    .run();
  moveCaretPastSelectedNode(editor);

  return inserted;
};
