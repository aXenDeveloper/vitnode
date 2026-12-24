import type { Context } from "hono";

import {
  EDITOR_UPLOAD_KINDS,
  type EditorUploadKind,
  isEditorUploadKind,
} from "@/lib/shared/editor-uploads";
import { loadUserRoles, type RoleRow } from "@/lib/user-roles";

import { mostGenerousLimit } from "./reactions/policy";

/** Every kind: what an AdminCP session with `files:can_upload` may upload. */
export const ALL_EDITOR_UPLOAD_KINDS: ReadonlySet<EditorUploadKind> = new Set(
  EDITOR_UPLOAD_KINDS,
);

const KILOBYTE = 1024;

/** What a member may upload into editors, from all of their roles together. */
export interface EditorUploadPolicy {
  /** The kinds of files they may upload; empty when they may upload none. */
  kinds: ReadonlySet<EditorUploadKind>;
  /** Bytes the files they add to one post may take together; `null` = no limit. */
  maxSubmissionBytes: null | number;
  /** Bytes all of their stored files may take together; `null` = no limit. */
  maxTotalBytes: null | number;
}

/**
 * What a member's roles allow together. Only roles with `allowUploadFiles`
 * count: they add up their kinds, and the most generous one sets each limit.
 * Unknown kinds are ignored. Pure.
 */
export const effectiveEditorUploadPolicy = (
  roles: readonly Pick<
    RoleRow,
    | "allowUploadFiles"
    | "editorUploadKinds"
    | "maxStorageForSubmit"
    | "totalMaxStorage"
  >[],
): EditorUploadPolicy => {
  const uploading = roles.filter(role => role.allowUploadFiles);
  const bytesOf = (kilobytes: (null | number)[]): null | number => {
    const limit = mostGenerousLimit(kilobytes);

    return limit === null ? null : limit * KILOBYTE;
  };

  return {
    kinds: new Set(
      uploading.flatMap(role =>
        role.editorUploadKinds.filter(isEditorUploadKind),
      ),
    ),
    maxSubmissionBytes: bytesOf(
      uploading.map(role => role.maxStorageForSubmit),
    ),
    maxTotalBytes: bytesOf(uploading.map(role => role.totalMaxStorage)),
  };
};

const resolved = new WeakMap<Context, Promise<EditorUploadPolicy>>();

/**
 * The signed-in member's {@link EditorUploadPolicy}, read once per request.
 * Guests and suspended members (who reach routes as guests) may upload
 * nothing. Server-only.
 */
export const resolveEditorUploadPolicy = async (
  c: Context,
): Promise<EditorUploadPolicy> => {
  const cached = resolved.get(c);
  if (cached) return await cached;

  const user = c.get("user");
  const policy = (user ? loadUserRoles(c, user) : Promise.resolve([])).then(
    effectiveEditorUploadPolicy,
  );
  resolved.set(c, policy);

  return await policy;
};
