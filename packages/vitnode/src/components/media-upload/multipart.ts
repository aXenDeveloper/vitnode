import { manifest } from "@vitnode/api/manifest";

import { fetcher } from "@/tanstack/fetcher";

import type { SendMedia } from "./queue";

type Command =
  | {
      action: "start";
      name: string;
      size: number;
      mimeType: string;
      folderId?: number;
      replaceId?: number;
      duplicate?: "1";
    }
  | { action: "complete"; ticket: string; tags: string[] }
  | { action: "abort"; ticket: string };

const request = async (admin: boolean, body: Command, signal?: AbortSignal) => {
  const response = await fetcher({
    plugin: manifest.id,
    module: admin ? "admin/files" : "users/files",
    path: "/media/multipart",
    method: "post",
    args: { body },
    options: { signal },
  });
  if (!response.ok)
    throw Object.assign(new Error("Multipart request failed"), {
      status: response.status,
    });
  return response.json();
};

/** Only part bytes go to the presigned URL. Never forward cookies or API headers. */
const put = async (
  url: string,
  part: Blob,
  signal: AbortSignal,
  report: (loaded: number) => void,
): Promise<string> => {
  signal.throwIfAborted();
  if (new URL(url).protocol !== "https:")
    throw new Error("Expected an HTTPS upload URL");
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const cancel = () => xhr.abort();
    xhr.open("PUT", url);
    xhr.withCredentials = false;
    xhr.timeout = 120_000;
    xhr.upload.onprogress = e => report(e.loaded);
    const fail = () => reject(new Error("Part upload failed"));
    xhr.onerror = xhr.ontimeout = xhr.onabort = fail;
    xhr.onload = () => {
      const tag = xhr.getResponseHeader("ETag");
      if (xhr.status >= 200 && xhr.status < 300 && tag) resolve(tag);
      else fail();
    };
    signal.addEventListener("abort", cancel, { once: true });
    xhr.onloadend = () => signal.removeEventListener("abort", cancel);
    xhr.send(part);
  });
};

/** Upload one part at a time, retaining completed ETags while paused. */
export const sendParts = async (
  ...[upload, signal, duplicate, report, wait]: Parameters<SendMedia>
) => {
  const { file, admin, folderId, replaceId } = upload;
  const start = await request(
    admin,
    {
      action: "start",
      name: file.name,
      size: file.size,
      mimeType: file.type,
      folderId: folderId ?? undefined,
      replaceId,
      duplicate: duplicate ? "1" : undefined,
    },
    signal,
  );
  if (start.state === "unavailable") return null;
  if (start.state !== "started") throw new Error("Cannot start upload");
  const tags: string[] = [];
  try {
    for (const [index, url] of start.urls.entries()) {
      // Only the next signed part waits for the queue. An active part can finish.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await wait();
      const at = index * start.partBytes;
      const part = file.slice(at, at + start.partBytes);
      const began = performance.now();
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const tag = await put(url, part, signal, loaded => {
        const speed = (loaded * 1000) / Math.max(1, performance.now() - began);
        const sent = at + loaded;
        report(
          sent / file.size,
          speed,
          speed ? Math.ceil((file.size - sent) / speed) : 0,
        );
      });
      tags.push(tag);
    }
    const result = await request(
      admin,
      { action: "complete", ticket: start.ticket, tags },
      signal,
    );
    if (result.state !== "stored") throw new Error("Cannot finish upload");
    return { duplicate: result.duplicate };
  } catch (error) {
    await request(admin, { action: "abort", ticket: start.ticket }).catch(
      () => undefined,
    );
    throw error;
  }
};
