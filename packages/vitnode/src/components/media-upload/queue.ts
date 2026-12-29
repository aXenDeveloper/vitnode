import { manifest } from "@vitnode/api/manifest";

import { buildApiUrl } from "@/lib/fetcher/raw";

import { mediaAction } from "../media/requests";
import { sendParts } from "./multipart";

export interface MediaUpload {
  admin: boolean;
  file: File;
  /** A path relative to the selected virtual folder, without the file name. */
  folders?: readonly string[];
  folderId: number | null;
  replaceId?: number;
  onUploaded: () => void;
}

export type TransferState =
  | "queued"
  | "uploading"
  | "failed"
  | "duplicate"
  | "done";
export interface Transfer {
  id: number;
  name: string;
  state: TransferState;
  progress: number;
  bytesPerSecond: number;
  secondsLeft: number;
  status?: number;
  multipart?: boolean;
}
interface Job {
  file: MediaUpload;
  controller?: AbortController;
  duplicate: boolean;
  row: Transfer;
}

export type SendMedia = (
  upload: MediaUpload,
  signal: AbortSignal,
  duplicate: boolean,
  report: (
    progress: number,
    bytesPerSecond: number,
    secondsLeft: number,
  ) => void,
  wait: () => Promise<void>,
) => Promise<{ duplicate: boolean }>;

const uploadMedia: SendMedia = async (
  upload,
  signal,
  duplicate,
  report,
  wait,
) => {
  let parentId = upload.folderId;
  // Children depend on the parent id. The endpoint resolves existing paths
  // atomically, including those created by a parallel transfer in this batch.
  for (const name of upload.folders ?? []) {
    signal.throwIfAborted();
    if (!name || name === "." || name === ".." || /[/\\]/.test(name))
      throw new Error();
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const result = await mediaAction(upload.admin, {
      action: "createFolder",
      name,
      parentId,
      directory: true,
    });
    if (!result.id) throw new Error();
    parentId = result.id;
  }
  signal.throwIfAborted();

  if (
    upload.file.size >= 8 * 1024 * 1024 &&
    upload.file.size <= 32 * 1024 * 1024 &&
    upload.file.type
  ) {
    const result = await sendParts(
      { ...upload, folderId: parentId },
      signal,
      duplicate,
      report,
      wait,
    );
    if (result) return result;
    signal.throwIfAborted();
  }
  const body = new FormData();
  body.append("file", upload.file);
  if (parentId) body.append("folderId", String(parentId));
  if (upload.replaceId) body.append("replaceId", String(upload.replaceId));
  if (duplicate) body.append("duplicate", "1");

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const started = performance.now();
    const cancel = () => xhr.abort();
    xhr.open(
      "POST",
      buildApiUrl({
        module: upload.admin ? "admin/files" : "users/files",
        path: "/media/upload",
        pluginId: manifest.id,
      }),
    );
    xhr.withCredentials = true;
    xhr.responseType = "json";
    xhr.timeout = 10 * 60_000;
    xhr.upload.onprogress = event => {
      if (!event.lengthComputable || !event.total) return;
      const speed =
        (event.loaded * 1000) / Math.max(1, performance.now() - started);
      report(
        event.loaded / event.total,
        speed,
        speed ? Math.ceil((event.total - event.loaded) / speed) : 0,
      );
    };
    const fail = () =>
      reject(Object.assign(new Error("Upload failed"), { status: xhr.status }));
    xhr.onerror = xhr.onabort = xhr.ontimeout = fail;
    xhr.onload = () => {
      const result = xhr.response as {
        duplicate?: boolean;
        id?: number;
      } | null;
      if (xhr.status < 200 || xhr.status >= 300 || !result?.id) {
        fail();
        return;
      }
      resolve({ duplicate: result.duplicate === true });
    };
    signal.addEventListener("abort", cancel, { once: true });
    xhr.onloadend = () => signal.removeEventListener("abort", cancel);
    xhr.send(body);
  });
};

/** One queue survives route changes. Only unfinished jobs retain browser File objects. */
export const createMediaQueue = (send: SendMedia = uploadMedia) => {
  let nextId = 0;
  let active = 0;
  let paused = false;
  const jobs = new Map<number, Job>();
  const completed = new Map<number, Transfer>();
  const listeners = new Set<() => void>();
  let snapshot = { paused, rows: [] as Transfer[] };
  const publish = () => {
    snapshot = {
      paused,
      rows: [
        ...Array.from(jobs.values(), job => job.row),
        ...completed.values(),
      ],
    };
    for (const listener of listeners) listener();
  };
  const complete = (job: Job) => {
    jobs.delete(job.row.id);
    completed.set(job.row.id, { ...job.row, state: "done", progress: 1 });
    job.file.onUploaded();
  };
  const start = (job: Job) => {
    const controller = new AbortController();
    job.controller = controller;
    job.row = {
      ...job.row,
      progress: 0,
      bytesPerSecond: 0,
      secondsLeft: 0,
      state: "uploading",
    };
    active++;
    void send(
      job.file,
      controller.signal,
      job.duplicate,
      (progress, bytesPerSecond, secondsLeft) => {
        if (controller.signal.aborted) return;
        job.row = { ...job.row, progress, bytesPerSecond, secondsLeft };
        publish();
      },
      async () => {
        controller.signal.throwIfAborted();
        job.row = { ...job.row, multipart: true };
        publish();
        if (!paused) return;
        await new Promise<void>(resolve => {
          const resume = () => {
            if (paused && !controller.signal.aborted) return;
            listeners.delete(resume);
            controller.signal.removeEventListener("abort", resume);
            resolve();
          };
          listeners.add(resume);
          controller.signal.addEventListener("abort", resume, { once: true });
        });
        controller.signal.throwIfAborted();
      },
    )
      .then(
        result => {
          if (controller.signal.aborted) return;
          if (result.duplicate) job.row = { ...job.row, state: "duplicate" };
          else complete(job);
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          const status =
            error instanceof Error &&
            "status" in error &&
            typeof error.status === "number"
              ? error.status
              : 0;
          job.row = { ...job.row, state: "failed", status };
        },
      )
      .finally(() => {
        active--;
        job.controller = undefined;
        pump();
      });
  };
  function pump() {
    for (const job of jobs.values()) {
      if (active >= 3 || paused) break;
      if (job.row.state === "queued") start(job);
    }
    publish();
  }
  return {
    add(files: readonly MediaUpload[]) {
      for (const file of files) {
        const id = ++nextId;
        jobs.set(id, {
          file,
          duplicate: false,
          row: {
            id,
            name: file.file.name,
            state: "queued",
            progress: 0,
            bytesPerSecond: 0,
            secondsLeft: 0,
          },
        });
      }
      pump();
    },
    cancel(id: number) {
      jobs.get(id)?.controller?.abort();
      jobs.delete(id);
      completed.delete(id);
      publish();
    },
    clear() {
      for (const job of jobs.values()) job.controller?.abort();
      jobs.clear();
      completed.clear();
      paused = false;
      publish();
    },
    setPaused(value: boolean) {
      paused = value;
      pump();
    },
    retry(id: number) {
      const job = jobs.get(id);
      if (!job || !["failed", "duplicate"].includes(job.row.state)) return;
      job.duplicate ||= job.row.state === "duplicate";
      job.row = { ...job.row, state: "queued" };
      pump();
    },
    reuse(id: number) {
      const job = jobs.get(id);
      if (job?.row.state !== "duplicate") return;
      complete(job);
      publish();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => snapshot,
  };
};
