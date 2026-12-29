import type { Context } from "hono";

import { eq, or } from "drizzle-orm";
import { createHash } from "node:crypto";
import { z } from "zod";

import type { AnyContentModel } from "@/content/server/model";

import { fileSources } from "@/content/server/file-documents";
import { core_content_file_refs } from "@/database/content";
import { core_reactions } from "@/database/reactions";
import { core_site_settings } from "@/database/site";
import { core_users } from "@/database/users";
import { detectImageMimeType } from "@/lib/image-signature";
import { readImageSize } from "@/lib/image-size";
import {
  findUserImageHolders,
  resolveUserImagePolicy,
  USER_IMAGE_FOLDERS,
  USER_IMAGE_KINDS,
  USER_IMAGE_MIME_TYPES,
  type UserImageKind,
} from "@/lib/user-images";
import { invalidateSessionCacheForUser } from "@/models/session-revoke";
import { DEFAULT_IMAGE_MAX_PIXELS } from "@/models/storage";
import {
  findStoredFile,
  type StoredFileResult,
} from "@/models/storage/stored-files";

type Db = Omit<Context["var"]["db"], "$client">;

/**
 * The call itself is wrong, so nothing was read or written.
 *
 * - `invalid`: a value of the wrong type, or an unknown key.
 * - `not_checked`: the image doesn't come from {@link checkHistoricalUserImage}
 *   of this process.
 * - `transaction_required`: `tx` is the database, not a transaction.
 */
export type UserImageImportErrorCode =
  | "invalid"
  | "not_checked"
  | "transaction_required";

export class UserImageImportError extends Error {
  constructor(
    code: UserImageImportErrorCode,
    message: string,
    field: null | string = null,
  ) {
    super(message);
    this.name = "UserImageImportError";
    this.code = code;
    this.field = field;
  }

  readonly code: UserImageImportErrorCode;
  readonly field: null | string;
}

/** The file that should become a member's picture. */
export interface HistoricalUserImage {
  /** Its `core_files` id. */
  fileId: number;
  kind: UserImageKind;
  userId: number;
}

/**
 * Why a file can't become the picture.
 *
 * - `member_missing`, `file_missing`: no such account or file.
 * - `not_public`: a private file. It never becomes a public picture.
 * - `other_owner`: the file belongs to another member, or to nobody.
 * - `other_folder`: it wasn't uploaded as this kind of picture.
 * - `in_use`: another member, the other picture of this member, a content
 *   record or its history, the site's branding or a reaction holds it. Removing
 *   the picture later would delete the file there too.
 * - `type_unsupported`: not JPEG, PNG or WebP.
 * - `type_mismatch`: the bytes are another format than the file says.
 * - `too_large`: more bytes than the member's roles allow.
 * - `too_many_pixels`: more than `storage.image.maxPixels`, 40 million unless
 *   the config says otherwise.
 * - `damaged`: the bytes aren't the ones that were stored, or don't say how
 *   large the image is.
 * - `unreadable`: the storage gave no object. A storage that is down looks the
 *   same, so ask again before you call it lost.
 */
export type HistoricalUserImageProblem =
  | "damaged"
  | "file_missing"
  | "in_use"
  | "member_missing"
  | "not_public"
  | "other_folder"
  | "other_owner"
  | "too_large"
  | "too_many_pixels"
  | "type_mismatch"
  | "type_unsupported"
  | "unreadable";

/**
 * What {@link checkHistoricalUserImage} read from the stored bytes. Pass the
 * object itself to {@link attachHistoricalUserImage}: a copy, or one kept from
 * another process, is refused.
 */
export interface CheckedUserImage extends Readonly<HistoricalUserImage> {
  readonly dimensions: { readonly height: number; readonly width: number };
  readonly mimeType: string;
  /** Bytes. */
  readonly size: number;
}

/**
 * - `already_linked`: the file is this member's picture. Nothing to do.
 * - `occupied`: the member has another picture, `fileId`. It stays.
 * - `invalid`: the file can't be the picture, and `problem` says why.
 */
type Refused =
  | { fileId: number; status: "occupied" }
  | { problem: HistoricalUserImageProblem; status: "invalid" }
  | { status: "already_linked" };

export type HistoricalUserImageCheck =
  | Refused
  | { image: CheckedUserImage; status: "ready" };

export type HistoricalUserImageResult =
  | Refused
  | {
      /**
       * Call it once your transaction has committed. It drops the member's
       * cached sessions, which carry the address of their picture. Without it
       * they see the old one for up to a minute.
       */
      afterCommit: () => Promise<void>;
      status: "linked";
    };

const id = z.number().int().positive().max(2_147_483_647);
const inputSchema = z.strictObject({
  fileId: id,
  kind: z.enum(USER_IMAGE_KINDS),
  userId: id,
});

const invalid = (
  problem: HistoricalUserImageProblem,
): Extract<Refused, { status: "invalid" }> => ({ problem, status: "invalid" });

const memberColumns = {
  avatar: core_users.avatarId,
  cover: core_users.coverId,
  id: core_users.id,
  roleId: core_users.roleId,
};

/** What the member's slot already says about the file, whatever the file is. */
const refusedBySlot = (
  member: Record<UserImageKind, null | number> | undefined,
  { fileId, kind }: HistoricalUserImage,
): null | Refused => {
  if (!member) return invalid("member_missing");
  const current = member[kind];
  if (current === null) return null;

  return current === fileId
    ? { status: "already_linked" }
    : { fileId: current, status: "occupied" };
};

const problemOf = (
  result: Exclude<StoredFileResult, { status: "found" }>,
): HistoricalUserImageProblem => {
  if (result.status !== "mismatch") return "file_missing";
  // Privacy first, so a report never plays a private file down.
  if (result.fields.includes("visibility")) return "not_public";
  if (result.fields.includes("userId")) return "other_owner";
  if (result.fields.includes("folder")) return "other_folder";

  return "damaged";
};

/**
 * Whether anything but the member's own slot points at the file. Files named in
 * rich text aren't found: that would read every document of the site.
 */
const isHeldElsewhere = async (
  c: Context,
  db: Db,
  fileId: number,
): Promise<boolean> => {
  if ((await findUserImageHolders(db, fileId)).length > 0) return true;

  const [pin] = await db
    .select({ id: core_content_file_refs.id })
    .from(core_content_file_refs)
    .where(eq(core_content_file_refs.fileId, fileId))
    .limit(1);
  if (pin) return true;

  const [reaction] = await db
    .select({ id: core_reactions.id })
    .from(core_reactions)
    .where(
      or(
        eq(core_reactions.fileId, fileId),
        eq(core_reactions.posterFileId, fileId),
      ),
    )
    .limit(1);
  if (reaction) return true;

  const [site] = await db
    .select({ id: core_site_settings.id })
    .from(core_site_settings)
    .where(
      or(
        eq(core_site_settings.appIcon192FileId, fileId),
        eq(core_site_settings.appIcon512FileId, fileId),
        eq(core_site_settings.faviconFileId, fileId),
        eq(core_site_settings.logoDarkFileId, fileId),
        eq(core_site_settings.logoFileId, fileId),
        eq(core_site_settings.socialImageFileId, fileId),
      ),
    )
    .limit(1);
  if (site) return true;

  const models: { model: AnyContentModel }[] =
    c.get("core")?.contentModels ?? [];
  for (const { model } of models) {
    for (const { files = [], table } of fileSources(model, true)) {
      if (files.length === 0) continue;
      // One statement at a time: `db` can be a transaction.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const [record] = await db
        .select({ fileId: files[0] })
        .from(table)
        .where(or(...files.map(column => eq(column, fileId))))
        .limit(1);
      if (record) return true;
    }
  }

  return false;
};

/** What the transaction compares again. Never handed out. */
const evidenceOf = new WeakMap<
  CheckedUserImage,
  { key: string; sha256: string }
>();

/**
 * Reads a stored file and says whether it may become a member's avatar or
 * cover. For trusted server code such as an import: it checks no permission.
 * Server-only.
 *
 * It reads the bytes from the storage, so call it before you open the
 * transaction, then pass `image` to {@link attachHistoricalUserImage}. It
 * changes nothing and makes no URL.
 *
 * The file has to be a public JPEG, PNG or WebP that was uploaded as this
 * member's picture: owned by them, in the folder `USER_IMAGE_FOLDERS[kind]`,
 * and within the size their roles allow. As for staff, it doesn't matter
 * whether those roles let them upload one. Format and pixel size come from the
 * stored bytes, not from what the upload claimed. The image isn't decoded.
 *
 * @throws {UserImageImportError} When the input is malformed.
 * @throws What the storage throws, such as a missing adapter.
 *
 * @example
 * ```ts
 * import { USER_IMAGE_FOLDERS, USER_IMAGE_MIME_TYPES } from "@vitnode/api/lib/user-images";
 * import {
 *   attachHistoricalUserImage,
 *   checkHistoricalUserImage,
 * } from "@vitnode/api/models/user/import-image";
 *
 * const { id: fileId } = await c.get("storage").upload({
 *   allowedMimeTypes: [...USER_IMAGE_MIME_TYPES],
 *   file,
 *   folder: USER_IMAGE_FOLDERS.avatar,
 *   metadata: { archiveAvatar: transferToken },
 *   userId,
 * });
 * const checked = await checkHistoricalUserImage(c, { fileId, kind: "avatar", userId });
 * if (checked.status !== "ready") return report(sourceId, checked);
 *
 * const result = await c.get("db").transaction(async tx => {
 *   const attached = await attachHistoricalUserImage(c, tx, checked.image);
 *   await tx.insert(archive_avatars).values({ fileId, sourceId, status: attached.status });
 *
 *   return attached;
 * });
 * if (result.status === "linked") await result.afterCommit();
 * ```
 */
export const checkHistoricalUserImage = async (
  c: Context,
  input: HistoricalUserImage,
): Promise<HistoricalUserImageCheck> => {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    const field =
      issue.code === "unrecognized_keys"
        ? issue.keys[0]
        : issue.path.map(String).join(".");
    throw new UserImageImportError(
      "invalid",
      `${field ? `"${field}"` : "The input"}: ${issue.message}`,
      field || null,
    );
  }
  const { fileId, kind, userId } = parsed.data;

  const db = c.get("db");
  const [member] = await db
    .select(memberColumns)
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  const refused = refusedBySlot(member, parsed.data);
  if (refused) return refused;

  const found = await findStoredFile(c, {
    find: { id: fileId },
    folder: USER_IMAGE_FOLDERS[kind],
    userId,
    visibility: "public",
  });
  if (found.status !== "found") return invalid(problemOf(found));
  const { file } = found;

  const mimeType = USER_IMAGE_MIME_TYPES.find(type => type === file.mimeType);
  if (!mimeType) return invalid("type_unsupported");
  const policy = await resolveUserImagePolicy(c, member, { ignoreAllow: true });
  if (file.size > policy[kind].maxBytes) return invalid("too_large");
  if (await isHeldElsewhere(c, db, fileId)) return invalid("in_use");

  const bytes = await c.get("storage").readBytes(file.key, file.size);
  if (!bytes) return invalid("unreadable");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (
    bytes.byteLength !== file.size ||
    (file.sha256 !== null && file.sha256 !== sha256)
  ) {
    return invalid("damaged");
  }
  if (detectImageMimeType(bytes) !== mimeType) return invalid("type_mismatch");
  const dimensions = readImageSize(bytes);
  if (!dimensions || dimensions.height < 1 || dimensions.width < 1) {
    return invalid("damaged");
  }
  const maxPixels =
    c.get("core").storage?.image?.maxPixels ?? DEFAULT_IMAGE_MAX_PIXELS;
  if (dimensions.height * dimensions.width > maxPixels) {
    return invalid("too_many_pixels");
  }

  const image: CheckedUserImage = Object.freeze({
    dimensions: Object.freeze(dimensions),
    fileId,
    kind,
    mimeType,
    size: file.size,
    userId,
  });
  evidenceOf.set(image, { key: file.key, sha256: file.sha256 ?? sha256 });

  return { image, status: "ready" };
};

/**
 * Makes a checked file the member's avatar or cover inside the caller's
 * transaction. For trusted server code such as an import: it checks no
 * permission. Server-only. See {@link checkHistoricalUserImage} for an example.
 *
 * It only fills an empty slot. A picture the member has, chosen meanwhile or
 * not, is never replaced or deleted. The member's row and the file's stay
 * locked until your transaction ends, and what can change since the check is
 * compared again: the file's owner, folder, visibility and contents, and who
 * else uses it.
 *
 * Nobody hears about it: no event, no notification and no Activity Logs entry.
 *
 * A removed picture looks like one that was never there, so look in your own
 * mapping first, and don't call this again for a member it names.
 *
 * Rolling back unlinks the picture, but the file stays in the storage and in
 * `core_files`, where a later run can use it. Before you delete such a file, ask
 * `findUserImageHolders` from `@vitnode/api/lib/user-images`: deleting one in
 * use removes the member's picture.
 *
 * @throws {UserImageImportError} Before anything is read.
 */
export const attachHistoricalUserImage = async (
  c: Context,
  tx: Db,
  image: CheckedUserImage,
): Promise<HistoricalUserImageResult> => {
  if (!("rollback" in tx)) {
    throw new UserImageImportError(
      "transaction_required",
      "Pass the transaction, not the database.",
    );
  }
  const evidence = evidenceOf.get(image);
  if (!evidence) {
    throw new UserImageImportError(
      "not_checked",
      "Pass the image that checkHistoricalUserImage returned.",
    );
  }
  const { fileId, kind, userId } = image;

  // The member first, then the file. Whoever changes the picture waits here.
  const [member] = await tx
    .select(memberColumns)
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1)
    .for("no key update");
  const refused = refusedBySlot(member, image);
  if (refused) return refused;

  const found = await findStoredFile(
    c,
    {
      find: { id: fileId },
      folder: USER_IMAGE_FOLDERS[kind],
      size: image.size,
      userId,
      visibility: "public",
    },
    { tx },
  );
  if (found.status !== "found") return invalid(problemOf(found));
  const { file } = found;
  if (
    file.key !== evidence.key ||
    file.mimeType !== image.mimeType ||
    (file.sha256 !== null && file.sha256 !== evidence.sha256)
  ) {
    return invalid("damaged");
  }
  if (await isHeldElsewhere(c, tx, fileId)) return invalid("in_use");

  await tx
    .update(core_users)
    .set(kind === "avatar" ? { avatarId: fileId } : { coverId: fileId })
    .where(eq(core_users.id, userId));

  return {
    afterCommit: async () => {
      await invalidateSessionCacheForUser(c, userId);
    },
    status: "linked",
  };
};
