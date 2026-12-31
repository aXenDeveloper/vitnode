import {
  afterEach,
  aroundEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { runInStartRequest } from "@/tests/start-request";

import { loadContentBookmarkState } from "./query";

const API_ORIGIN = "http://api.test";
const SAVED_AT = "2026-10-01T10:00:00.000Z";

// Topic 9 is saved; nothing else is.
const apiFetch = vi.fn<typeof fetch>(async url => {
  const type = url instanceof URL ? url.searchParams.get("contentTypeId") : "";
  const items = type === "forum.topic" ? [{ id: "9", savedAt: SAVED_AT }] : [];

  return await Promise.resolve(
    new Response(JSON.stringify({ items }), { status: 200 }),
  );
});

const requested = () =>
  apiFetch.mock.calls.map(([url]) => {
    if (!(url instanceof URL)) throw new Error("no URL reached fetch");

    return Object.fromEntries(url.searchParams);
  });

aroundEach(async runTest => {
  await runInStartRequest(`${API_ORIGIN}/forum`, runTest);
});

beforeEach(() => {
  apiFetch.mockClear();
  vi.stubEnv("VITNODE_API_URL", API_ORIGIN);
  vi.stubGlobal("fetch", apiFetch);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("loadContentBookmarkState", () => {
  it("asks once per content type for every card read in the same tick", async () => {
    const reads = [
      { contentTypeId: "forum.topic", itemId: 9 },
      { contentTypeId: "forum.topic", itemId: 10 },
      // The same topic twice on one page shares one id.
      { contentTypeId: "forum.topic", itemId: "9" },
      { contentTypeId: "blog.post", itemId: 4 },
    ].map(
      async target => await loadContentBookmarkState({ ...target, userId: 2 }),
    );

    const states = await Promise.all(reads);

    expect(states).toEqual([
      { savedAt: SAVED_AT },
      { savedAt: null },
      { savedAt: SAVED_AT },
      // Each type is answered from its own response.
      { savedAt: null },
    ]);
    expect(requested()).toEqual([
      { contentTypeId: "forum.topic", ids: "9,10" },
      { contentTypeId: "blog.post", ids: "4" },
    ]);
  });

  it("never shares a batch between two viewers", async () => {
    await Promise.all([
      loadContentBookmarkState({
        contentTypeId: "forum.topic",
        itemId: 9,
        userId: 2,
      }),
      loadContentBookmarkState({
        contentTypeId: "forum.topic",
        itemId: 9,
        userId: 3,
      }),
    ]);

    expect(apiFetch).toHaveBeenCalledTimes(2);
  });

  it("rejects every read of a batch the API refused", async () => {
    apiFetch.mockResolvedValueOnce(new Response(null, { status: 401 }));

    await expect(
      Promise.all([
        loadContentBookmarkState({
          contentTypeId: "forum.topic",
          itemId: 9,
          userId: 2,
        }),
        loadContentBookmarkState({
          contentTypeId: "forum.topic",
          itemId: 10,
          userId: 2,
        }),
      ]),
    ).rejects.toMatchObject({ status: 401 });
  });
});
