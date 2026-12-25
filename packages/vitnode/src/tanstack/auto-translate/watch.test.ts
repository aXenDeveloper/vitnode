import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AutoTranslateItemRequest, lookupAutoTranslations } from "./query";

import { autoTranslateItemKey, AutoTranslateStore } from "./store";
import { watchTranslations } from "./watch";

const body = { name: "body", fingerprint: "a".repeat(64) };
const title = { name: "title", fingerprint: "b".repeat(64) };
const key = (id: number) => autoTranslateItemKey("topic", id);
const setup = (auto: boolean, count = 1) => {
  const store = new AutoTranslateStore();
  const targets = new Map<string, AutoTranslateItemRequest>();
  for (let id = 1; id <= count; id++) {
    targets.set(key(id), { contentTypeId: "topic", id, fields: [title, body] });
  }
  const pending = {
    locale: "en",
    items: [...targets.values()].map(item => ({
      ...item,
      id: String(item.id),
      fields: [
        { ...title, state: "ready" as const, value: "Title" },
        { ...body, state: "pending" as const },
      ],
    })),
  };
  store.ingest(pending, [...targets.values()]);
  const lookup = vi.fn<typeof lookupAutoTranslations>().mockResolvedValue(null);
  const watcher = watchTranslations(store, targets, "en", auto, lookup);
  return { store, targets, lookup, pending, watcher };
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("live translations", () => {
  it("coalesces completion hints and ignores older pending answers after the result arrives", async () => {
    const { watcher, store, targets, lookup, pending } = setup(true);
    lookup.mockResolvedValue({
      locale: "en",
      items: [
        {
          contentTypeId: "topic",
          id: "1",
          fields: [{ ...body, state: "ready", value: "Done" }],
        },
      ],
    });
    watcher.schedule(true);
    watcher.schedule(true);
    await vi.advanceTimersByTimeAsync(50);
    expect(lookup.mock.calls[0][0].items[0].fields).toEqual([body]);
    store.ingest(pending, [...targets.values()]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(store.get("en", key(1), "body", body.fingerprint)?.value).toBe(
      "Done",
    );
    expect(lookup).toHaveBeenCalledTimes(1);
    watcher.stop();
  });
  it("reads every pending batch without a socket and stops after leaving", async () => {
    const { watcher, lookup } = setup(true, 32);
    await vi.advanceTimersByTimeAsync(750);
    expect(lookup.mock.calls.map(([request]) => request.items.length)).toEqual([
      30, 2,
    ]);
    watcher.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(lookup).toHaveBeenCalledTimes(2);
  });
  it("respects manual mode and times out only the clicked post without dropping its saved title", async () => {
    const { watcher, store, lookup } = setup(false, 2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(lookup).not.toHaveBeenCalled();
    store.setManual("en", key(1));
    await vi.advanceTimersByTimeAsync(60_001);
    expect(store.get("en", key(1), "body", body.fingerprint)?.reason).toBe(
      "failed",
    );
    expect(store.get("en", key(1), "title", title.fingerprint)?.value).toBe(
      "Title",
    );
    expect(store.get("en", key(2), "body", body.fingerprint)?.state).toBe(
      "pending",
    );
    watcher.stop();
  });
});
