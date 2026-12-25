import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { CHAT, stubUploads, type Upload } from "@/tests/browser";

import { ChatsRequestError } from "./transport";
import { uploadChatFile } from "./upload";

const file = new File(["x"], "salary.pdf", { type: "application/pdf" });
const failureOf = async (attempt: Promise<unknown>) =>
  await attempt.catch((error: unknown) => error);
let uploads: Upload[];

beforeEach(() => {
  uploads = stubUploads();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("reports progress and resolves with the stored file", async () => {
  const onProgress = vi.fn();
  const attempt = uploadChatFile(CHAT, file, { onProgress });

  uploads[0].progress(1, 4);
  uploads[0].answer(201, { id: 5 });

  expect(await attempt).toEqual({ id: 5 });
  expect(onProgress).toHaveBeenCalledExactlyOnceWith(0.25);
});

it("keeps the code and limit of a refusal, without the file's name", async () => {
  const attempt = failureOf(uploadChatFile(CHAT, file));

  uploads[0].answer(413, { code: "file_too_large", limit: 5 });

  const error = await attempt;
  expect(error).toMatchObject({
    code: "file_too_large",
    limit: 5,
    status: 413,
  });
  expect(String(error)).not.toContain("salary");
});

it.each<[string, (upload: Upload) => void, number]>([
  ["a proxy that refuses", upload => upload.answer(413, "<html>"), 413],
  ["a lost connection", upload => upload.fail(), 0],
])("names no reason after %s", async (_what, end, status) => {
  const attempt = failureOf(uploadChatFile(CHAT, file));

  end(uploads[0]);

  expect(await attempt).toMatchObject({ code: null, status });
});

it("stops the request when the upload is cancelled, before or during it", async () => {
  const aborter = new AbortController();
  const attempt = failureOf(
    uploadChatFile(CHAT, file, { signal: aborter.signal }),
  );

  aborter.abort();
  const again = failureOf(
    uploadChatFile(CHAT, file, { signal: aborter.signal }),
  );

  for (const error of [await attempt, await again]) {
    expect(error).not.toBeInstanceOf(ChatsRequestError);
    expect(error).toMatchObject({ name: "AbortError" });
  }
  expect(uploads).toMatchObject([{ isAborted: true }]);
});
