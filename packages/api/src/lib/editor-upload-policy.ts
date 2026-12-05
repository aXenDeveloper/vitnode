import type { Context } from "hono";

import { inArray } from "drizzle-orm";

import { core_roles } from "@/database/roles";
import { getUserRoleIds } from "@/lib/check-staff-permission";
import {
  EDITOR_UPLOAD_KINDS,
  type EditorUploadKind,
  isEditorUploadKind,
} from "@/lib/shared/editor-uploads";

/** Every kind: what an AdminCP session with `files:can_upload` may upload. */
export const ALL_EDITOR_UPLOAD_KINDS: ReadonlySet<EditorUploadKind> = new Set(
  EDITOR_UPLOAD_KINDS,
);

const NO_KINDS: ReadonlySet<EditorUploadKind> = new Set();

/**
 * The kinds of files a member may upload into editors: every kind any of
 * their roles grants. Unknown values are ignored. Pure.
 */
export const effectiveEditorUploadKinds = (
  roles: readonly { editorUploadKinds: readonly string[] }[],
): ReadonlySet<EditorUploadKind> =>
  new Set(
    roles.flatMap(role => role.editorUploadKinds.filter(isEditorUploadKind)),
  );

const resolved = new WeakMap<Context, Promise<ReadonlySet<EditorUploadKind>>>();

/**
 * The signed-in member's editor upload kinds, read once per request. Guests
 * and suspended members (who reach routes as guests) get none. Server-only.
 */
export const resolveEditorUploadKinds = async (
  c: Context,
): Promise<ReadonlySet<EditorUploadKind>> => {
  const cached = resolved.get(c);
  if (cached) return await cached;

  const user = c.get("user");
  const kinds = user
    ? getUserRoleIds(c, user).then(async roleIds =>
        effectiveEditorUploadKinds(
          await c
            .get("db")
            .select({ editorUploadKinds: core_roles.editorUploadKinds })
            .from(core_roles)
            .where(inArray(core_roles.id, roleIds)),
        ),
      )
    : Promise.resolve(NO_KINDS);
  resolved.set(c, kinds);

  return await kinds;
};
