import { expect, it, vi } from "vitest";

import { createMediaQueue, type MediaUpload } from "./queue";

const item = (): MediaUpload => ({
  file: new File(["abc"], "demo.txt", { type: "text/plain" }),
  admin: false,
  folderId: null,
  onUploaded: vi.fn(),
});

it("keeps queued files until resumed and ignores completions after cancellation", async () => {
  const send = vi.fn(async () => await Promise.resolve({ duplicate: false }));
  const queue = createMediaQueue(send);
  const a = item(),
    b = item();
  queue.setPaused(true);
  queue.add([a, b]);
  expect(send).not.toHaveBeenCalled();
  queue.setPaused(false);
  queue.cancel(1);
  await vi.waitFor(() =>
    expect(queue.snapshot().rows.map(row => row.state)).toEqual(["done"]),
  );
  expect(a.onUploaded).not.toHaveBeenCalled();
  expect(b.onUploaded).toHaveBeenCalledTimes(1);
});

it("waits for the owner's decision before writing a duplicate", async () => {
  const send = vi.fn(
    async (_item: MediaUpload, _signal: AbortSignal, copy: boolean) =>
      await Promise.resolve({ duplicate: !copy }),
  );
  const queue = createMediaQueue(send);
  const a = item(),
    b = item();
  queue.add([a, b]);
  await vi.waitFor(() =>
    expect(queue.snapshot().rows.map(row => row.state)).toEqual([
      "duplicate",
      "duplicate",
    ]),
  );
  queue.reuse(1);
  queue.retry(2);
  await vi.waitFor(() =>
    expect(queue.snapshot().rows.every(row => row.state === "done")).toBe(true),
  );
  expect(send.mock.calls.map(args => args[2])).toEqual([false, false, true]);
  expect(a.onUploaded).toHaveBeenCalledTimes(1);
  expect(b.onUploaded).toHaveBeenCalledTimes(1);
});

it("aborts pending parts and drops old private names on an identity change", async () => {
  const ready = Promise.withResolvers<undefined>();
  const queue = createMediaQueue(
    async (_file, signal, _duplicate, _report, wait) => {
      await ready.promise;
      await wait();
      signal.throwIfAborted();
      return { duplicate: false };
    },
  );
  const a = item();
  queue.add([a]);
  queue.setPaused(true);
  ready.resolve(undefined);
  await vi.waitFor(() => expect(queue.snapshot().rows[0].multipart).toBe(true));
  queue.clear();
  expect(queue.snapshot()).toEqual({ paused: false, rows: [] });
  expect(a.onUploaded).not.toHaveBeenCalled();
});
