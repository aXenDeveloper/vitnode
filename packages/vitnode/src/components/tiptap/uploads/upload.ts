import type { EditorUploadResult } from "@vitnode/api/lib/shared/editor-uploads";

import {
  EDITOR_UPLOAD_STORAGE_FULL,
  EDITOR_UPLOAD_SUBMISSION_LIMIT,
} from "@vitnode/api/lib/shared/editor-uploads";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { readApiErrorMessage } from "@/lib/read-api-error";

/** The member's roles leave no storage for the file. */
export class EditorStorageFullError extends Error {}

/** The file alone is over what the member's roles let one post hold. */
export class EditorFileTooLargeError extends Error {
  constructor(limit: number) {
    super();
    this.limit = limit;
  }

  /** The most bytes one post may hold. */
  readonly limit: number;
}

/** The API refused the file; the message is the reason it gave. */
export class EditorUploadRefusedError extends Error {}

/** Throws the limit of the member's roles that refused the file, if one did. */
const throwRoleLimit = async (response: Response): Promise<void> => {
  if (response.status !== 403) return;
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as null | { code?: unknown; limit?: unknown };

  if (body?.code === EDITOR_UPLOAD_STORAGE_FULL) {
    throw new EditorStorageFullError();
  }
  if (
    body?.code === EDITOR_UPLOAD_SUBMISSION_LIMIT &&
    typeof body.limit === "number"
  ) {
    throw new EditorFileTooLargeError(body.limit);
  }
};

const requestUpload = async (
  session: "admin" | "member",
  formData: FormData,
): Promise<Response> =>
  session === "admin"
    ? await fetcherClient({
        plugin: manifest.id,
        formData,
        method: "post",
        module: "admin/files",
        options: { credentials: "include" },
        path: "/editor",
      })
    : await fetcherClient({
        plugin: manifest.id,
        formData,
        method: "post",
        module: "users/files",
        options: { credentials: "include" },
        path: "/editor",
      });

export const uploadEditorFile = async (
  session: "admin" | "member",
  file: File,
  { contentType }: { contentType?: string } = {},
): Promise<EditorUploadResult> => {
  const formData = new FormData();
  formData.append("file", file);
  if (contentType) formData.append("contentType", contentType);

  const response = await requestUpload(session, formData);
  await throwRoleLimit(response);
  if (!response.ok) {
    const reason = await readApiErrorMessage(response);
    if (reason !== null) throw new EditorUploadRefusedError(reason);

    throw new Error(`The upload answered ${response.status}.`);
  }

  return await response.json();
};
