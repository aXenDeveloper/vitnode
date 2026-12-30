import {
  EDITOR_ATTACHMENT_ACCEPT,
  EDITOR_IMAGE_MIME_TYPES,
  editorAttachmentKindOf,
  isEditorAttachment,
  isEditorImageMimeType,
} from "@vitnode/api/lib/shared/editor-uploads";

import type { FileKind } from "@/contract/values";

const MB = 1024 * 1024;

export type FileProblem = "too_large" | "too_many" | "type";

const kindOf = (file: File): FileKind | null => {
  if (isEditorImageMimeType(file.type)) return "image";
  if (!isEditorAttachment(file)) return null;

  return editorAttachmentKindOf(file.type) === "archive"
    ? "archive"
    : "document";
};

/** What the file picker offers for the kinds a site allows. */
export const acceptFor = (kinds: readonly FileKind[]): string =>
  [
    ...(kinds.includes("image") ? EDITOR_IMAGE_MIME_TYPES : []),
    ...(kinds.some(kind => kind !== "image") ? [EDITOR_ATTACHMENT_ACCEPT] : []),
  ].join(",");

/**
 * Sorts out files the server would refuse, before anything is uploaded. The
 * server looks at the bytes as well, so passing here is not a promise.
 */
export const sortFiles = (
  files: readonly File[],
  {
    kinds,
    maxFileMb,
    room,
  }: {
    kinds: readonly FileKind[];
    maxFileMb: number;
    /** How many more the message can take. */
    room: number;
  },
): { accepted: File[]; problems: FileProblem[] } => {
  const problems = new Set<FileProblem>();
  const accepted: File[] = [];
  for (const file of files) {
    const kind = kindOf(file);
    if (!kind || !kinds.includes(kind)) problems.add("type");
    else if (file.size > maxFileMb * MB) problems.add("too_large");
    else if (accepted.length >= room) problems.add("too_many");
    else accepted.push(file);
  }

  return { accepted, problems: [...problems] };
};
