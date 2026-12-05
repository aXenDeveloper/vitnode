import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import type { AnyContentModel } from "@/content/server/model";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import {
  contentPrivateAdminFileUrl,
  contentUploadVisibility,
} from "@/content/access/server/files";
import { fileEditorUploadedEvent } from "@/events/files";
import { CONFIG } from "@/lib/config";
import {
  EDITOR_ATTACHMENT_MIME_TYPES,
  EDITOR_IMAGE_MIME_TYPES,
  EDITOR_UPLOAD_FOLDER,
  EDITOR_UPLOAD_KINDS,
  EDITOR_VIDEO_MIME_TYPES,
  editorAttachmentKindOf,
  type EditorUploadKind,
  editorUploadMaxBytes,
  type EditorUploadResult,
  isEditorAttachment,
  isEditorImageMimeType,
  isEditorVideoMimeType,
} from "@/lib/shared/editor-uploads";

const zodEditorUploadForm = z.object({
  /**
   * The content type the document belongs to. One with access rules (and an
   * adapter with a private store) gets the file stored privately.
   */
  contentType: z.string().max(100).optional(),
  file: z.instanceof(File).openapi({ format: "binary", type: "string" }),
});

const zodEditorUploadResult = z.object({
  height: z.number().nullable(),
  id: z.number(),
  kind: z.enum(EDITOR_UPLOAD_KINDS),
  mimeType: z.string().nullable(),
  name: z.string(),
  size: z.number(),
  url: z.string(),
  width: z.number().nullable(),
});

const zodEditorUploadRejection = z.object({ error: z.string() });

/** The kinds of editor uploads this session may store, as `400`/`403` say. */
export type EditorUploadKinds = ReadonlySet<EditorUploadKind>;

export const editorUploadRequest = {
  body: {
    required: true,
    content: { "multipart/form-data": { schema: zodEditorUploadForm } },
  },
};

export const editorUploadResponses = {
  200: {
    content: { "application/json": { schema: zodEditorUploadResult } },
    description: "File stored in core_files",
  },
  400: {
    content: { "application/json": { schema: zodEditorUploadRejection } },
    description: "Not a file the editor accepts, or too large",
  },
  403: {
    content: { "application/json": { schema: zodEditorUploadRejection } },
    description:
      "A kind of file (image, video, attachment) the uploader may not upload",
  },
};

const SIGNATURES: Record<string, readonly (readonly number[])[]> = {
  archive: [
    [0x50, 0x4b, 0x03, 0x04],
    [0x50, 0x4b, 0x05, 0x06],
  ],
  legacyOffice: [[0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]],
  pdf: [[0x25, 0x50, 0x44, 0x46, 0x2d]],
};

const signaturesFor = (mimeType: string): readonly (readonly number[])[] => {
  if (mimeType === "application/pdf") return SIGNATURES.pdf;
  if (
    mimeType === "application/msword" ||
    mimeType === "application/vnd.ms-powerpoint"
  ) {
    return SIGNATURES.legacyOffice;
  }

  return SIGNATURES.archive;
};

const hasAttachmentSignature = async (file: File): Promise<boolean> => {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());

  return signaturesFor(file.type).some(signature =>
    signature.every((byte, index) => head[index] === byte),
  );
};

const FTYP = [0x66, 0x74, 0x79, 0x70];

const WEBM_EBML = [0x1a, 0x45, 0xdf, 0xa3];

/** MP4 opens with a box whose type, at byte 4, is `ftyp`; WebM with EBML. */
const hasVideoSignature = async (file: File): Promise<boolean> => {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());

  return file.type === "video/webm"
    ? WEBM_EBML.every((byte, index) => head[index] === byte)
    : FTYP.every((byte, index) => head[index + 4] === byte);
};

const kindOf = (file: File): EditorUploadKind | null => {
  if (isEditorImageMimeType(file.type)) return "image";
  if (isEditorVideoMimeType(file.type)) return "video";
  if (editorAttachmentKindOf(file.type) !== null) return "attachment";

  return null;
};

const ALLOWED_MIME_TYPES: Record<EditorUploadKind, string[]> = {
  attachment: EDITOR_ATTACHMENT_MIME_TYPES,
  image: [...EDITOR_IMAGE_MIME_TYPES],
  video: [...EDITOR_VIDEO_MIME_TYPES],
};

type EditorUploadOutcome =
  | { error: string; status: 400 | 403 }
  | { result: EditorUploadResult; status: 200 };

const rejected = (
  error: string,
  status: 400 | 403 = 400,
): EditorUploadOutcome => ({ error, status });

/**
 * Stores one file dropped, pasted or inserted into an editor in `core_files`
 * and emits `file.editor.uploaded`. `kinds` says what the uploader may store:
 * images, videos (MP4, WebM) and attachments (PDF, Word, PowerPoint, ZIP).
 * A file of another kind is answered `403`, an unknown type `400`. Videos and
 * attachments are stored only when their first bytes match the declared type
 * (and, for attachments, the extension too).
 */
export const storeEditorUpload = async (
  c: Context<EnvVitNode>,
  {
    contentType,
    file,
    kinds,
    session = "admin",
    userId,
  }: {
    /** The content type the document belongs to, when it is content. */
    contentType?: string;
    file: File;
    /** The kinds the uploader may store: everything for staff, their roles' kinds for members. */
    kinds: EditorUploadKinds;
    /** Which session uploads, for the URL a private file is shown from. */
    session?: "admin" | "member";
    userId: number;
  },
): Promise<EditorUploadOutcome> => {
  const kind = kindOf(file);
  if (kind === null) {
    return rejected(
      `"${file.type || "unknown"}" is not a file type this editor accepts.`,
    );
  }
  if (!kinds.has(kind)) {
    return rejected(`Your roles do not allow uploading ${kind} files.`, 403);
  }

  if (kind === "attachment") {
    if (!isEditorAttachment(file)) {
      return rejected(
        `"${file.name}" does not have the extension its type "${file.type}" needs.`,
      );
    }
    if (!(await hasAttachmentSignature(file))) {
      return rejected(`"${file.name}" is not a valid ${file.type} file.`);
    }
  }
  if (kind === "video" && !(await hasVideoSignature(file))) {
    return rejected(`"${file.name}" is not a valid ${file.type} file.`);
  }

  const model = contentType
    ? (
        (c.get("core")?.contentModels ?? []) as { model: AnyContentModel }[]
      ).find(entry => entry.model.definition.id === contentType)?.model
    : undefined;
  const visibility = model ? contentUploadVisibility(c, model) : "public";

  try {
    const stored = await c.get("storage").upload({
      allowedMimeTypes: ALLOWED_MIME_TYPES[kind],
      file,
      folder: EDITOR_UPLOAD_FOLDER,
      maxBytes: editorUploadMaxBytes(kind),
      metadata: {
        source: "editor",
        ...(model ? { contentTypeId: model.definition.id } : {}),
      },
      userId,
      visibility,
    });
    await c
      .get("events")
      .emit(fileEditorUploadedEvent, { fileId: stored.id, kind, userId });

    return {
      result: {
        height: stored.dimensions?.height ?? null,
        id: stored.id,
        kind,
        mimeType: stored.mimeType,
        name: stored.name,
        size: stored.size,
        // A private file has no public URL: the uploader sees it through the
        // download route of their own session until the document is saved,
        // and readers through the record's authorized route.
        url:
          visibility === "private"
            ? session === "admin"
              ? contentPrivateAdminFileUrl(stored.id)
              : `${CONFIG.api.origin.replace(/\/$/, "")}/api/@vitnode/core/users/files/${stored.id}/download?inline=true`
            : stored.url,
        width: stored.dimensions?.width ?? null,
      },
      status: 200,
    };
  } catch (error) {
    if (error instanceof HTTPException && error.status === 400) {
      return rejected(error.message);
    }

    throw error;
  }
};
