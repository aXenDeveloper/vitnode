import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { bindViewer } from "@/client/viewer";
import {
  type ApiCall,
  CHAT,
  settle,
  stubApi,
  stubUploads,
  type Upload,
  VIEWER,
} from "@/tests/browser";

import {
  addFiles,
  removeFile,
  retryFile,
  takeFiles,
  usePendingFiles,
} from "./uploads";

const DELETE = "DELETE files/5";
const photo = new File(["x"], "photo.png", { type: "image/png" });
let uploads: Upload[];
let calls: ApiCall[];
const released: string[] = [];

/** Attaches one image and returns the list as the composer shows it. */
const attach = () => {
  const { result } = renderHook(() => usePendingFiles(CHAT));
  act(() => addFiles(CHAT, [photo]));

  return result;
};
const answer = async (upload: Upload, status = 201) => {
  act(() => upload.answer(status, status === 201 ? { id: 5 } : {}));
  await settle();
};

beforeEach(() => {
  vi.useFakeTimers();
  uploads = stubUploads();
  calls = stubApi({ [DELETE]: () => new Response(null, { status: 204 }) });
  released.length = 0;
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(url => {
    released.push(url);
  });
  bindViewer(VIEWER);
});

afterEach(() => {
  cleanup();
  bindViewer(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("shows progress, then hands the stored file to the message", async () => {
  const pending = attach();
  act(() => uploads[0].progress(1, 2));
  expect(pending.current).toMatchObject([
    { progress: 0.5, status: "uploading" },
  ]);

  await answer(uploads[0]);
  expect(pending.current).toMatchObject([{ progress: 1, status: "done" }]);

  let taken: unknown;
  act(() => {
    taken = takeFiles(CHAT);
  });
  expect(taken).toEqual([{ id: 5 }]);
  expect(pending.current).toEqual([]);
  // The files belong to the message now: only the local picture goes.
  expect(calls).toEqual([]);
  expect(released).toEqual(["blob:photo"]);
});

it("keeps a failed file with its reason and sends it again on request", async () => {
  const pending = attach();
  act(() => uploads[0].answer(413, { code: "file_too_large", limit: 5 }));
  await settle();
  expect(pending.current).toMatchObject([
    { error: { code: "file_too_large", limit: 5 }, status: "error" },
  ]);

  act(() => retryFile(CHAT, pending.current[0].key));
  expect(pending.current).toMatchObject([{ error: null, status: "uploading" }]);
  await answer(uploads[1]);

  expect(pending.current).toMatchObject([{ status: "done" }]);
});

it("cancels an upload that is removed, without showing an error", async () => {
  const pending = attach();

  act(() => removeFile(CHAT, pending.current[0].key));
  await settle();

  expect(uploads[0].isAborted).toBe(true);
  expect(pending.current).toEqual([]);
  expect(calls).toEqual([]);
});

it("removes an uploaded file from the server as well", async () => {
  const pending = attach();
  await answer(uploads[0]);

  act(() => removeFile(CHAT, pending.current[0].key));
  await settle();

  expect(calls.map(call => call.route)).toEqual([DELETE]);
});

it("stops the uploads of an account that is no longer signed in", () => {
  attach();

  act(() => bindViewer(9));

  expect(uploads[0].isAborted).toBe(true);
  expect(released).toEqual(["blob:photo"]);
});
