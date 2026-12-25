import type { Context } from "hono";

import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { detectImageMimeType } from "@vitnode/api/lib/image-signature";
import {
  editorAttachmentKindOf,
  isEditorAttachment,
  isEditorImageMimeType,
} from "@vitnode/api/lib/shared/editor-uploads";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { ChatFile } from "@/contract/messages";
import type { ChatsSettings } from "@/contract/settings";
import type { ConversationKind, FileKind } from "@/contract/values";

import { chats_files } from "@/database/messages";
import { roleSettings } from "@/role-settings";

import type { Access } from "./access";
import type { Actor, Db } from "./viewer";

import { refuse } from "./errors";
import { CHATS_FOLDER, queueFileDrop } from "./files-cleanup";

export type ChatFileRow = typeof chats_files.$inferSelect;

const MB = 1024 * 1024;

/** Files a member can have uploaded in one conversation without sending them. */
const MAX_UNSENT_FILES = 20;

/** A stored attachment as the API sends it. Never the storage key or the core file's id. */
export const toChatFile = (row: ChatFileRow): ChatFile => ({
  available: row.fileId !== null,
  height: row.height,
  id: row.id,
  kind: row.kind,
  mimeType: row.mimeType,
  name: row.name,
  size: row.size,
  width: row.width,
});

/**
 * Whether files can be attached in a kind of conversation at all: the site's
 * switches and storage that keeps files private. Without a private store the
 * upload control must not be shown, and uploads are refused.
 */
export const areFilesOn = (
  c: Context,
  settings: Pick<ChatsSettings, "filesEnabled" | "globalFilesEnabled">,
  kind: ConversationKind,
): boolean =>
  settings.filesEnabled &&
  (kind !== "global" || settings.globalFilesEnabled) &&
  c.get("storage").supportsPrivateFiles();

/** {@link areFilesOn} plus the member's role. Use it for capabilities and limits. */
export const canAttachFiles = async (
  c: Context,
  settings: Pick<ChatsSettings, "filesEnabled" | "globalFilesEnabled">,
  kind: ConversationKind,
  viewer: Actor,
): Promise<boolean> =>
  areFilesOn(c, settings, kind) &&
  (await getRoleSetting(c, roleSettings.files.upload, viewer));

/**
 * Throws unless the member may attach `fileCount` files here now. Every send
 * with files calls it - the upload was allowed earlier, but the switch, the
 * role or the limit may have changed since.
 */
export const assertCanAttach = async (
  c: Context,
  {
    conversation,
    settings,
    viewer,
  }: Pick<Access, "conversation" | "settings" | "viewer">,
  fileCount = 1,
): Promise<void> => {
  if (!areFilesOn(c, settings, conversation.kind)) refuse("feature_off");
  if (!(await getRoleSetting(c, roleSettings.files.upload, viewer))) {
    refuse("not_allowed");
  }
  if (fileCount > settings.maxFilesPerMessage) {
    refuse("too_many_files", { limit: settings.maxFilesPerMessage });
  }
};

const startsWith = (bytes: Uint8Array, signature: readonly number[]) =>
  signature.every((byte, index) => bytes[index] === byte);

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const EMPTY_ZIP = [0x50, 0x4b, 0x05, 0x06];
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];
const LEGACY_OFFICE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/** An Office file is a ZIP too; entry names are stored uncompressed, so they tell the two apart. */
const isOfficeZip = (bytes: Buffer, folder: string) =>
  startsWith(bytes, ZIP) &&
  bytes.includes("[Content_Types].xml") &&
  bytes.includes(folder);

/** What a file really is by its bytes, extension and declared type together, or `null` when they disagree. */
export const detectFileKind = (
  file: { name: string; type: string },
  bytes: Buffer,
): FileKind | null => {
  if (isEditorImageMimeType(file.type)) {
    return detectImageMimeType(bytes) === file.type ? "image" : null;
  }
  if (!isEditorAttachment(file)) return null;
  switch (editorAttachmentKindOf(file.type)) {
    case "archive":
      return startsWith(bytes, ZIP) || startsWith(bytes, EMPTY_ZIP)
        ? "archive"
        : null;
    case "pdf":
      return startsWith(bytes, PDF) ? "document" : null;
    case "slides":
      return startsWith(bytes, LEGACY_OFFICE) || isOfficeZip(bytes, "ppt/")
        ? "document"
        : null;
    case "word":
      return startsWith(bytes, LEGACY_OFFICE) || isOfficeZip(bytes, "word/")
        ? "document"
        : null;
    default:
      return null;
  }
};

// Control characters, and direction overrides that make "gpj.exe" read as "exe.jpg".
const UNSAFE_NAME = /[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;

const cleanFileName = (name: string): string => {
  const base = name.split(/[/\\]/).pop() ?? "";
  const clean = base.replace(UNSAFE_NAME, "").trim() || "file";
  if (clean.length <= 200) return clean;
  const dot = clean.lastIndexOf(".");
  const extension = dot > 0 ? clean.slice(dot).slice(0, 10) : "";

  return clean.slice(0, 200 - extension.length) + extension;
};

/** Stores bytes no public URL, AdminCP page or alt-text provider reaches. */
const storePrivately = async (c: Context, file: File, ownerId: null | number) =>
  await c
    .get("storage")
    .upload({
      confidential: true,
      file,
      folder: CHATS_FOLDER,
      metadata: { source: "chats" },
      userId: ownerId,
      visibility: "private",
    })
    .catch((error: unknown) => {
      // Core's message is English prose about the file; the browser gets a code.
      if (error instanceof HTTPException && error.status === 400) {
        return refuse("file_type");
      }
      throw error;
    });

/**
 * Checks and stores one file for a conversation the member can write in. It
 * belongs to nobody but them until a message carries it. The caller has
 * checked access and that they can write.
 */
export const storeChatFile = async (
  c: Context,
  access: Access,
  upload: File,
): Promise<ChatFileRow> => {
  await assertCanAttach(c, access);
  const { conversation, settings, viewer } = access;
  const maxSize = await getRoleSetting(c, roleSettings.files.max_size, viewer);
  if (maxSize !== null && upload.size > maxSize * MB) {
    refuse("file_too_large", { limit: maxSize });
  }
  if (upload.size === 0) refuse("file_type");

  const file = new File([upload], cleanFileName(upload.name), {
    type: upload.type,
  });
  const kind = detectFileKind(file, Buffer.from(await file.arrayBuffer()));
  if (!kind || !settings.fileKinds.includes(kind)) return refuse("file_type");

  const db = c.get("db");
  const [unsent] = await db
    .select({ value: count() })
    .from(chats_files)
    .where(
      and(
        eq(chats_files.conversationId, conversation.id),
        eq(chats_files.uploaderId, viewer.id),
        isNull(chats_files.messageId),
        isNull(chats_files.scheduledId),
      ),
    );
  if ((unsent?.value ?? 0) >= MAX_UNSENT_FILES) {
    refuse("too_many_files", { limit: MAX_UNSENT_FILES });
  }

  const stored = await storePrivately(c, file, viewer.id);
  const [row] = await db
    .insert(chats_files)
    .values({
      conversationId: conversation.id,
      fileId: stored.id,
      height: stored.dimensions?.height ?? null,
      kind,
      mimeType: stored.mimeType ?? file.type,
      name: stored.name,
      size: stored.size,
      uploaderId: viewer.id,
      width: stored.dimensions?.width ?? null,
    })
    .returning();

  return row;
};

/**
 * Attaches uploaded files to a message or a scheduled one, in the order given.
 * Refuses the whole write with `file_unavailable` unless every file is the
 * member's own, from this conversation, not used yet and still stored.
 * `fromScheduled` lets a scheduled message hand its files to the message it
 * becomes. Call it inside the write's transaction, after {@link assertCanAttach}.
 */
export const claimFiles = async (
  tx: Db,
  {
    conversationId,
    fileIds,
    fromScheduled = false,
    messageId,
    scheduledId,
    uploaderId,
  }: {
    conversationId: number;
    fileIds: readonly number[];
    fromScheduled?: boolean;
    uploaderId: number;
  } & (
    | { messageId: number; scheduledId?: undefined }
    | { messageId?: undefined; scheduledId: number }
  ),
): Promise<ChatFileRow[]> => {
  const ids = [...new Set(fileIds)];
  if (ids.length === 0) return [];
  const rows = await tx
    .select()
    .from(chats_files)
    .where(inArray(chats_files.id, ids))
    .orderBy(chats_files.id)
    .for("update");
  const isMine = (row: ChatFileRow) =>
    row.conversationId === conversationId &&
    row.uploaderId === uploaderId &&
    row.messageId === null &&
    row.fileId !== null &&
    (row.scheduledId === null ||
      row.scheduledId === scheduledId ||
      (fromScheduled && messageId !== undefined));
  if (rows.length !== ids.length || !rows.every(isMine)) {
    return refuse("file_unavailable");
  }

  const claimed: ChatFileRow[] = [];
  for (const [position, id] of ids.entries()) {
    const [row] = await tx
      .update(chats_files)
      .set({
        messageId: messageId ?? null,
        position,
        scheduledId: scheduledId ?? null,
      })
      .where(eq(chats_files.id, id))
      .returning();
    claimed.push(row);
  }

  return claimed;
};

/**
 * Takes the files off messages that were deleted, and queues their stored
 * bytes for deletion with the same transaction. Nobody can open them once it
 * commits.
 */
export const releaseMessageFiles = async (
  c: Context,
  tx: Db,
  messageIds: readonly number[],
): Promise<void> => {
  if (messageIds.length === 0) return;
  const rows = await tx
    .delete(chats_files)
    .where(inArray(chats_files.messageId, [...messageIds]))
    .returning({ fileId: chats_files.fileId });
  await queueFileDrop(
    c,
    tx,
    rows.map(row => row.fileId),
  );
};

const MAX_AVATAR_MB = 2;

/** Stores a group's picture, owned by the group rather than whoever uploaded it. The caller checks they manage it. */
export const storeGroupAvatar = async (
  c: Context,
  upload: File,
): Promise<number> => {
  if (!c.get("storage").supportsPrivateFiles()) refuse("feature_off");
  if (upload.size > MAX_AVATAR_MB * MB) {
    refuse("file_too_large", { limit: MAX_AVATAR_MB });
  }
  const file = new File([upload], cleanFileName(upload.name), {
    type: upload.type,
  });
  const kind = detectFileKind(file, Buffer.from(await file.arrayBuffer()));
  if (kind !== "image") refuse("file_type");

  return (await storePrivately(c, file, null)).id;
};
