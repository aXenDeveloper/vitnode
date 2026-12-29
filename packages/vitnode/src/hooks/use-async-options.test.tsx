import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useAsyncOptions } from "./use-async-options";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const typing = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400);
  });
};

it("ignores the answer of an older search that comes back last", async () => {
  const answers = new Map<string, (options: string[]) => void>();
  const { result } = renderHook(() =>
    useAsyncOptions(
      async (search: string) =>
        await new Promise<string[]>(resolve => {
          answers.set(search, resolve);
        }),
    ),
  );

  act(() => {
    result.current.search("a");
  });
  await typing();
  act(() => {
    result.current.search("anna");
  });
  await typing();

  await act(async () => {
    answers.get("anna")?.(["Anna"]);
    await Promise.resolve();
    answers.get("a")?.(["Adam", "Anna"]);
  });

  expect(result.current).toMatchObject({
    isSearching: false,
    options: ["Anna"],
  });
});

it("reports a failed search and repeats it on retry", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const load = vi
    .fn<(search: string) => Promise<string[]>>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(["Anna"]);
  const { result } = renderHook(() => useAsyncOptions(load));

  act(() => {
    result.current.search("ann");
  });
  await typing();
  expect(result.current).toMatchObject({ hasFailed: true, isSearching: false });

  await act(async () => {
    result.current.retry();
    await Promise.resolve();
  });
  expect(load).toHaveBeenLastCalledWith("ann");
  expect(result.current).toMatchObject({ hasFailed: false, options: ["Anna"] });
});
