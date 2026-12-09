import type { Context } from "hono";

import { describe, expect, it, vi } from "vitest";

import {
  createRequestMemo,
  IN_PROCESS_REQUEST_SCOPE,
  requestScopeOf,
} from "./request-scope";

const contextOf = (method: string, scope?: object): Context =>
  ({
    req: { method },
    env: scope ? { [IN_PROCESS_REQUEST_SCOPE]: scope } : {},
  }) as unknown as Context;

describe("requestScopeOf", () => {
  it.each(["GET", "HEAD"])(
    "shares the page render's scope with an in-process %s",
    method => {
      const render = {};

      expect(requestScopeOf(contextOf(method, render))).toBe(render);
    },
  );

  it.each(["POST", "PATCH", "PUT", "DELETE"])(
    "keeps a %s to its own context, so a write reads live",
    method => {
      const c = contextOf(method, {});

      expect(requestScopeOf(c)).toBe(c);
    },
  );

  it("keeps a request that came over the network to its own context", () => {
    const c = contextOf("GET");

    expect(requestScopeOf(c)).toBe(c);
  });

  it("keeps a context without a request (background work) to itself", () => {
    const c = {} as Context;

    expect(requestScopeOf(c)).toBe(c);
  });
});

describe("createRequestMemo", () => {
  it("loads once for every read of one page render", async () => {
    const memo = createRequestMemo<number>();
    const render = {};
    const load = vi.fn<() => Promise<number>>().mockResolvedValue(1);

    await memo.get(contextOf("GET", render), "key", load);
    await memo.get(contextOf("GET", render), "key", load);

    expect(load).toHaveBeenCalledTimes(1);
  });

  it("loads again for another render, another key or a write", async () => {
    const memo = createRequestMemo<number>();
    const render = {};
    const load = vi.fn<() => Promise<number>>().mockResolvedValue(1);

    await memo.get(contextOf("GET", render), "key", load);
    await memo.get(contextOf("GET", {}), "key", load);
    await memo.get(contextOf("GET", render), "other", load);
    await memo.get(contextOf("POST", render), "key", load);

    expect(load).toHaveBeenCalledTimes(4);
  });

  it("forgets a failed load, so the next call tries again", async () => {
    const memo = createRequestMemo<number>();
    const c = contextOf("GET", {});
    const load = vi
      .fn<() => Promise<number>>()
      .mockRejectedValueOnce(new Error("connection lost"))
      .mockResolvedValueOnce(2);

    await expect(memo.get(c, "key", load)).rejects.toThrow("connection lost");
    await expect(memo.get(c, "key", load)).resolves.toBe(2);
  });

  it("loads again after forget", async () => {
    const memo = createRequestMemo<number>();
    const c = contextOf("GET", {});
    const load = vi.fn<() => Promise<number>>().mockResolvedValue(1);

    await memo.get(c, "key", load);
    memo.forget(c);
    await memo.get(c, "key", load);

    expect(load).toHaveBeenCalledTimes(2);
  });
});
