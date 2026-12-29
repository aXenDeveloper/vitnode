import type { Context } from "hono";

import {
  configurePageCacheStore,
  resetPageCacheStore,
} from "@vitnode/api/page-cache/store.server";
import { afterEach, expect, it, vi } from "vitest";

import { topicRef } from "@/content/refs";

import { forumPollMaintenance } from "./effects";

afterEach(() => {
  resetPageCacheStore();
});

it("expires the cached poll of every imported topic, or says it couldn't", async () => {
  const set = vi.fn(async (_key: string) => await Promise.resolve());
  configurePageCacheStore({ tags: { set } } as never, { maxLifetime: 60 });
  const refresh = async () => {
    await forumPollMaintenance.refresh({} as Context, {
      contentTypeId: topicRef.id,
      itemIds: ["7", "8"],
    });
  };

  await refresh();
  const expired = decodeURIComponent(set.mock.calls.join(" "));
  expect(expired).toContain("forum-poll:7");
  expect(expired).toContain("forum-poll:8");

  // Then the queue repeats the task.
  set.mockRejectedValue(new Error("The store is down."));
  await expect(refresh()).rejects.toThrow("could not be expired");
});
