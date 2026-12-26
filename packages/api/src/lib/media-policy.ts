import type { Context } from "hono";

import type { EditorUploadKind } from "./shared/editor-uploads";
import type { RoleRow } from "./user-roles";

import { checkStaffPermission } from "./check-staff-permission";
import { coreStaffPermissions } from "./core-staff-permissions";
import { mediaDefaults, type MediaSettings } from "./media-settings";
import { mostGenerousLimit } from "./reactions/policy";
import { loadUserRoles } from "./user-roles";

/** Effective permissions for this request. A null storage quota means unlimited. */
export interface MediaPolicy extends MediaSettings {
  maxTotalBytes: number | null;
  maxSubmissionBytes: number | null;
  kinds: EditorUploadKind[];
  usage: boolean;
  versions: boolean;
  transfer: boolean;
}

type MediaRole = Pick<
  RoleRow,
  | "allowUploadFiles"
  | "mediaSettings"
  | "editorUploadKinds"
  | "maxStorageForSubmit"
  | "totalMaxStorage"
>;
/** Only roles granting a capability contribute its limits. */
export const memberMediaPolicy = (roles: readonly MediaRole[]): MediaPolicy => {
  const all = roles.map(r => r.mediaSettings ?? mediaDefaults);
  const uploaders = roles.filter(r => r.mediaSettings?.upload);
  const libraries = uploaders.map(r => r.mediaSettings);
  const permits = (key: keyof MediaSettings) => all.some(s => s[key] === true);
  const highest = (key: keyof MediaSettings, source = libraries) =>
    source.length
      ? Math.max(...source.map(s => Number(s[key])))
      : Number(mediaDefaults[key]);
  const quota = (field: "totalMaxStorage" | "maxStorageForSubmit") => {
    const source = uploaders.length
      ? uploaders
      : roles.filter(role => role.allowUploadFiles);
    const kb = mostGenerousLimit(source.map(r => r[field]));
    return kb === null ? null : kb * 1024;
  };
  const allowed = (key: "extensions" | "mimeTypes") =>
    libraries.some(s => !s[key].length)
      ? []
      : [...new Set(libraries.flatMap(s => s[key]))];
  const folders = all.filter(s => s.folders);
  return {
    upload: permits("upload"),
    folders: permits("folders"),
    rename: permits("rename"),
    move: permits("move"),
    duplicate: permits("duplicate"),
    reuse: permits("reuse"),
    remove: permits("remove"),
    restore: permits("restore"),
    purge: permits("purge"),
    edit: permits("edit"),
    replace: permits("replace"),
    uploadFolders: libraries.some(s => s.uploadFolders && s.folders),
    zip: permits("zip"),
    ai: permits("ai"),
    usage: true,
    versions: permits("replace"),
    transfer: false,
    maxTotalBytes: quota("totalMaxStorage"),
    maxSubmissionBytes: quota("maxStorageForSubmit"),
    maxFiles: highest("maxFiles"),
    maxFolders: highest("maxFolders", folders),
    maxDepth: highest("maxDepth", folders),
    maxBatch: highest("maxBatch"),
    maxDailyBytes: highest("maxDailyBytes"),
    maxBytes: highest("maxBytes"),
    maxDimension: highest("maxDimension"),
    trashDays: highest(
      "trashDays",
      all.filter(s => s.remove),
    ),
    extensions: allowed("extensions"),
    mimeTypes: allowed("mimeTypes"),
    kinds: [...new Set(uploaders.flatMap(r => r.editorUploadKinds))],
  };
};
export const resolveMediaPolicy = async (
  c: Context,
  admin: boolean,
): Promise<MediaPolicy> => {
  if (!admin) {
    const user = c.get("user");
    return memberMediaPolicy(user ? await loadUserRoles(c, user) : []);
  }
  const p = coreStaffPermissions.admin.files;
  const [
    view,
    download,
    upload,
    remove,
    edit,
    organize,
    replace,
    stats,
    transfer,
  ] = await Promise.all(
    [
      p.canView,
      p.canDownload,
      p.canUpload,
      p.canDelete,
      p.canEditAlt,
      p.canOrganize,
      p.canReplace,
      p.canViewUsage,
      p.canTransfer,
    ].map(async grant =>
      checkStaffPermission(c, { ...grant, type: "admin" }),
    ),
  );
  return {
    ...mediaDefaults,
    upload,
    folders: organize,
    rename: organize,
    move: organize,
    duplicate: download && upload,
    reuse: view && download,
    remove,
    restore: remove,
    purge: remove,
    edit: upload && download,
    replace: replace && download && upload,
    uploadFolders: upload && organize,
    zip: download,
    ai: edit && download,
    usage: stats,
    versions: replace && download,
    transfer,
    maxTotalBytes: null,
    maxSubmissionBytes: null,
    kinds: ["image", "video", "attachment"],
    maxFiles: 1000000,
    maxFolders: 10000,
    maxDailyBytes: 1024 ** 4,
  };
};
