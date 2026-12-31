import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useJsonResource } from "./use-json-resource";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("reads private JSON, refreshes on success and keeps data on rejection", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json([1]))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json([2]))
    .mockResolvedValueOnce(new Response(null, { status: 409 }));
  vi.stubGlobal("fetch", request);
  const { result } = renderHook(() => useJsonResource<number[], number>("/data"));
  await waitFor(() => expect(result.current.data).toEqual([1]));
  await act(async () => {
    expect(await result.current.write(2)).toBe(true);
  });
  expect(request).toHaveBeenNthCalledWith(
    2,
    "/data",
    expect.objectContaining({
      body: "2",
      method: "POST",
    }),
  );
  expect(result.current.data).toEqual([2]);
  await act(async () => {
    expect(await result.current.write(3)).toBe(false);
  });
  expect(result.current.failed).toBe(true);
  expect(result.current.data).toEqual([2]);
  expect(request).toHaveBeenCalledTimes(4);
});

it("discards private data when the resource changes", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json([1]))
    .mockResolvedValueOnce(new Response(null, { status: 401 }));
  vi.stubGlobal("fetch", request);
  const { result, rerender } = renderHook((url: string) => useJsonResource(url), {
    initialProps: "/a",
  });
  await waitFor(() => expect(result.current.data).toEqual([1]));
  rerender("/b");
  expect(result.current.data).toBeUndefined();
  await waitFor(() => expect(result.current.failed).toBe(true));
  expect(result.current.data).toBeUndefined();
});
