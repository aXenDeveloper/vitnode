import { buildApiUrl } from "@vitnode/core/lib/fetcher/raw";

import type { ChatFile } from "@/contract/messages";

import { CHATS_ERROR_CODES } from "@/contract/errors";
import { manifest } from "@/manifest.gen";

import { ChatsRequestError } from "./transport";

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const refusalOf = (status: number, body: unknown): ChatsRequestError => {
  const code =
    typeof body === "object" && body !== null && "code" in body
      ? CHATS_ERROR_CODES.find(known => known === body.code)
      : undefined;

  return new ChatsRequestError(
    status,
    code ? { ...(body as object), code } : undefined,
  );
};

/**
 * Uploads one file for a message that is still being written. `XMLHttpRequest`
 * because `fetch` cannot report upload progress.
 *
 * @throws {@link ChatsRequestError}, or an `AbortError` once `signal` aborts.
 */
export const uploadChatFile = async (
  conversationId: number,
  file: File,
  {
    onProgress,
    signal,
  }: {
    /** From 0 to 1. */
    onProgress?: (progress: number) => void;
    signal?: AbortSignal;
  } = {},
): Promise<ChatFile> => {
  signal?.throwIfAborted();

  return await new Promise<ChatFile>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const formData = new FormData();
    formData.set("file", file);

    const onAbort = () => request.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    request.addEventListener("loadend", () =>
      signal?.removeEventListener("abort", onAbort),
    );
    request.upload.addEventListener("progress", event => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    });
    request.addEventListener("abort", () =>
      reject(new DOMException("The upload was cancelled.", "AbortError")),
    );
    request.addEventListener("error", () => reject(new ChatsRequestError(0)));
    request.addEventListener("load", () => {
      const body = parse(request.responseText);
      if (request.status === 201) resolve(body as ChatFile);
      else reject(refusalOf(request.status, body));
    });

    request.open(
      "POST",
      buildApiUrl({
        module: "files",
        params: { conversationId },
        path: "/{conversationId}",
        pluginId: manifest.id,
      }),
    );
    request.withCredentials = true;
    request.send(formData);
  });
};
