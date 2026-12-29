import { expect, it, vi } from "vitest";

import type { UniversalFetcher } from "@/lib/fetcher-client";

import { createPageFetcher } from "./page-data";

it("shares only matching GETs once and drops the remaining snapshot on release", async () => {
  const fallback = vi.fn(async () => Promise.resolve(Response.json("network")));
  const load = vi.fn(async () =>
    Promise.resolve(
      ["a", "b", "c"].map(key => ({
        body: key,
        path: `/api/@vitnode/core/widgets?key=${key}`,
        private: true,
      })),
    ),
  );
  const page = createPageFetcher(fallback as unknown as UniversalFetcher, load);
  const request = async (key: string, method = "get"): Promise<Response> =>
    page.fetcher({
      plugin: "@vitnode/core",
      method,
      module: "widgets",
      path: "/",
      args: { query: { key } },
    } as never);
  await request("a", "post");
  expect(load).not.toHaveBeenCalled();
  const [a, b] = await Promise.all([request("a"), request("b")]);
  expect(a.headers.get("cache-control")).toBe("private, no-store");
  expect(await a.json()).toBe("a");
  expect(await b.json()).toBe("b");
  expect(await (await request("a")).json()).toBe("network");
  expect(await (await request("d")).json()).toBe("network");
  page.release();
  expect(await (await request("c")).json()).toBe("network");
  expect(load).toHaveBeenCalledTimes(1);
  expect(fallback).toHaveBeenCalledTimes(4);
});
