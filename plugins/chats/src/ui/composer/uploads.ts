import type { ChatFile } from "@/contract/messages";

import {
  ChatsRequestError,
  deleteChatFile,
  uploadChatFile,
} from "@/client/api";
import { createStore, useStore } from "@/client/store";
import { onViewerChange } from "@/client/viewer";

import { newClientId } from "../thread/client-id";

/** A file attached to a message that is still being written. */
export interface PendingFile {
  error: ChatsRequestError | null;
  file: File;
  key: string;
  /** A local copy for an image, so its picture is there before the upload is. */
  previewUrl: null | string;
  /** From 0 to 1. */
  progress: number;
  status: "done" | "error" | "uploading";
  /** The server's copy once uploaded. */
  uploaded: ChatFile | null;
}

const NONE: readonly PendingFile[] = [];

// Outside React, so closing or minimizing a window does not drop an upload.
const store = createStore<ReadonlyMap<number, readonly PendingFile[]>>(
  new Map(),
);
const aborters = new Map<string, AbortController>();

const write = (
  conversationId: number,
  change: (files: readonly PendingFile[]) => readonly PendingFile[],
): void => {
  store.set(state => {
    const files = change(state.get(conversationId) ?? NONE);
    const next = new Map(state);
    if (files.length > 0) next.set(conversationId, files);
    else next.delete(conversationId);

    return next;
  });
};

const patch = (
  conversationId: number,
  key: string,
  change: Partial<PendingFile>,
): void => {
  write(conversationId, files =>
    files.map(item => (item.key === key ? { ...item, ...change } : item)),
  );
};

const find = (conversationId: number, key: string): PendingFile | undefined =>
  store
    .get()
    .get(conversationId)
    ?.find(item => item.key === key);

const upload = async (
  conversationId: number,
  { file, key }: Pick<PendingFile, "file" | "key">,
): Promise<void> => {
  const aborter = new AbortController();
  aborters.set(key, aborter);
  try {
    const uploaded = await uploadChatFile(conversationId, file, {
      onProgress: progress => patch(conversationId, key, { progress }),
      signal: aborter.signal,
    });
    if (find(conversationId, key)) {
      patch(conversationId, key, { progress: 1, status: "done", uploaded });
    } else {
      void deleteChatFile(uploaded.id).catch(() => undefined);
    }
  } catch (error) {
    if (aborter.signal.aborted) return;
    patch(conversationId, key, {
      error:
        error instanceof ChatsRequestError ? error : new ChatsRequestError(0),
      status: "error",
    });
  } finally {
    aborters.delete(key);
  }
};

export const addFiles = (
  conversationId: number,
  files: readonly File[],
): void => {
  const added = files.map<PendingFile>(file => ({
    error: null,
    file,
    key: newClientId(),
    previewUrl: file.type.startsWith("image/")
      ? URL.createObjectURL(file)
      : null,
    progress: 0,
    status: "uploading",
    uploaded: null,
  }));
  write(conversationId, current => [...current, ...added]);
  for (const item of added) void upload(conversationId, item);
};

const release = ({ key, previewUrl }: PendingFile): void => {
  aborters.get(key)?.abort();
  if (previewUrl) URL.revokeObjectURL(previewUrl);
};

/** Cancels a running upload or removes a finished one, also from the server. */
export const removeFile = (conversationId: number, key: string): void => {
  const item = find(conversationId, key);
  if (!item) return;
  release(item);
  write(conversationId, files => files.filter(file => file.key !== key));
  if (item.uploaded) {
    // An unsent file is cleaned up by the server anyway.
    void deleteChatFile(item.uploaded.id).catch(() => undefined);
  }
};

export const retryFile = (conversationId: number, key: string): void => {
  const item = find(conversationId, key);
  if (!item) return;
  patch(conversationId, key, { error: null, progress: 0, status: "uploading" });
  void upload(conversationId, item);
};

/** Empties the list after a send; the files now belong to the message. */
export const takeFiles = (conversationId: number): ChatFile[] => {
  const files = store.get().get(conversationId) ?? NONE;
  for (const item of files) release(item);
  write(conversationId, () => NONE);

  return files.flatMap(({ uploaded }) => (uploaded ? [uploaded] : []));
};

export const usePendingFiles = (
  conversationId: null | number,
): readonly PendingFile[] =>
  useStore(
    store,
    state =>
      conversationId === null ? NONE : (state.get(conversationId) ?? NONE),
    NONE,
  );

onViewerChange(() => {
  for (const files of store.get().values()) files.forEach(release);
  store.set(new Map());
});
