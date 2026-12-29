import { getFileExtension } from "../file-extension";
import { formatBytes } from "../format-bytes";

export const EDITOR_IMAGE_MIME_TYPES = [
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const EDITOR_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

export const EDITOR_ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024;

/** Videos the editor plays inline with `<video controls>`. */
export const EDITOR_VIDEO_MIME_TYPES = ["video/mp4", "video/webm"] as const;

/**
 * Largest video an editor accepts: short clips, kept under the API's default
 * 25 MB `maxBodySize` so an upload never hits that wall first.
 */
export const EDITOR_VIDEO_MAX_BYTES = 20 * 1024 * 1024;

export const EDITOR_VIDEO_ACCEPT = [
  ".mp4",
  ".webm",
  ...EDITOR_VIDEO_MIME_TYPES,
].join(",");

export const EDITOR_UPLOAD_FOLDER = "editor";

export const EDITOR_IMAGE_WRAPS = ["none", "left", "right"] as const;

export type EditorImageWrap = (typeof EDITOR_IMAGE_WRAPS)[number];

export const EDITOR_IMAGE_MIN_WIDTH = 10;

export const EDITOR_IMAGE_MAX_ALT_LENGTH = 500;

export type EditorAttachmentKind = "archive" | "pdf" | "slides" | "word";

const EDITOR_ATTACHMENT_TYPES: Readonly<
  Record<string, { extension: string; kind: EditorAttachmentKind }>
> = {
  "application/msword": { extension: ".doc", kind: "word" },
  "application/pdf": { extension: ".pdf", kind: "pdf" },
  "application/vnd.ms-powerpoint": { extension: ".ppt", kind: "slides" },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": {
    extension: ".pptx",
    kind: "slides",
  },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    extension: ".docx",
    kind: "word",
  },
  "application/x-zip-compressed": { extension: ".zip", kind: "archive" },
  "application/zip": { extension: ".zip", kind: "archive" },
};

export const EDITOR_ATTACHMENT_MIME_TYPES = Object.keys(
  EDITOR_ATTACHMENT_TYPES,
);

export const EDITOR_ATTACHMENT_ACCEPT = [
  ...new Set(
    Object.values(EDITOR_ATTACHMENT_TYPES).map(type => type.extension),
  ),
  ...EDITOR_ATTACHMENT_MIME_TYPES,
].join(",");

/**
 * What an editor upload becomes: an image, a playable video or a downloadable
 * attachment card. Roles grant members each kind separately.
 */
export const EDITOR_UPLOAD_KINDS = ["image", "video", "attachment"] as const;

export type EditorUploadKind = (typeof EDITOR_UPLOAD_KINDS)[number];

/** The kinds a role grants unless an administrator changes it. */
export const EDITOR_DEFAULT_UPLOAD_KINDS: readonly EditorUploadKind[] = [
  "image",
];

export const isEditorUploadKind = (value: unknown): value is EditorUploadKind =>
  typeof value === "string" &&
  (EDITOR_UPLOAD_KINDS as readonly string[]).includes(value);

/**
 * `code` of a refused upload that would take a member over the storage their
 * roles allow (`totalMaxStorage`).
 */
export const EDITOR_UPLOAD_STORAGE_FULL = "storage_full";

/**
 * `code` of a refused upload that alone is larger than all the files a member's
 * roles let them add to one post (`maxStorageForSubmit`). The answer carries
 * that limit as `limit`, in bytes.
 */
export const EDITOR_UPLOAD_SUBMISSION_LIMIT = "submission_limit";

/** Largest file of `kind` an editor accepts, in bytes. */
export const editorUploadMaxBytes = (kind: EditorUploadKind): number =>
  kind === "image"
    ? EDITOR_IMAGE_MAX_BYTES
    : kind === "video"
      ? EDITOR_VIDEO_MAX_BYTES
      : EDITOR_ATTACHMENT_MAX_BYTES;

export interface EditorUploadResult {
  height: null | number;
  id: number;
  kind: EditorUploadKind;
  mimeType: null | string;
  name: string;
  size: number;
  url: string;
  width: null | number;
}

export const editorAttachmentMeta = ({
  name,
  size,
}: {
  name: string;
  size: null | number;
}): string =>
  [
    getFileExtension(name).slice(1).toUpperCase(),
    size === null ? "" : formatBytes(size),
  ]
    .filter(Boolean)
    .join(" · ");

export const isEditorImageMimeType = (type: string): boolean =>
  (EDITOR_IMAGE_MIME_TYPES as readonly string[]).includes(type);

export const isEditorVideoMimeType = (
  type: unknown,
): type is (typeof EDITOR_VIDEO_MIME_TYPES)[number] =>
  typeof type === "string" &&
  (EDITOR_VIDEO_MIME_TYPES as readonly string[]).includes(type);

export const editorAttachmentKindOf = (
  mimeType: unknown,
): EditorAttachmentKind | null =>
  typeof mimeType === "string"
    ? (EDITOR_ATTACHMENT_TYPES[mimeType]?.kind ?? null)
    : null;

export const isEditorAttachment = ({
  name,
  type,
}: {
  name: string;
  type: string;
}): boolean =>
  EDITOR_ATTACHMENT_TYPES[type]?.extension === getFileExtension(name);

export const editorAttachmentMimeTypeFor = (name: string): null | string => {
  const extension = getFileExtension(name);
  const match = Object.entries(EDITOR_ATTACHMENT_TYPES).find(
    ([, type]) => type.extension === extension,
  );

  return match?.[0] ?? null;
};

export const isEditorImageWrap = (value: unknown): value is EditorImageWrap =>
  typeof value === "string" &&
  (EDITOR_IMAGE_WRAPS as readonly string[]).includes(value);

export const normalizeEditorImageWidth = (value: unknown): null | number => {
  const width =
    typeof value === "string" ? Number.parseFloat(value) : Number(value);
  if (value === null || !Number.isFinite(width)) return null;

  const rounded = Math.round(width);
  if (rounded >= 100) return null;

  return Math.max(EDITOR_IMAGE_MIN_WIDTH, rounded);
};

export const editorPositiveIntegerOf = (
  value: null | string,
): null | number => {
  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

export const isRemoteEditorImageUrl = (value: string): boolean => {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};
