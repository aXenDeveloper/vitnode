import { afterEach, expect, it, vi } from "vitest";

import { discoverTools } from "./tool-catalog";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("requests only discovery and retains just display metadata", async () => {
  const request = vi.fn(() =>
    Response.json({
      jsonrpc: "2.0",
      id: 1,
      result: {
        tools: [
          {
            name: "community.search",
            description: "Search posts",
            annotations: { readOnlyHint: true },
            inputSchema: {
              properties: { term: { default: "private" }, limit: {} },
              required: ["term"],
            },
          },
        ],
      },
    }),
  );
  vi.stubGlobal("fetch", request);
  const signal = new AbortController().signal;
  expect(await discoverTools(signal)).toEqual([
    {
      name: "community.search",
      description: "Search posts",
      inputs: [
        { name: "term", required: true },
        { name: "limit", required: false },
      ],
    },
  ]);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    "/api/mcp",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      signal,
    }),
  );
});

it("distinguishes a denied request from an unavailable endpoint", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 })),
  );
  const signal = new AbortController().signal;
  expect(await discoverTools(signal)).toBe("denied");
  expect(await discoverTools(signal)).toBe("unavailable");
});
