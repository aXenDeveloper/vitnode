import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { type SearchSource, searchSourceQueryOptions } from "./sources";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("searchSourceQueryOptions", () => {
  it("gives up on a source that never answers", async () => {
    const timeout = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
    const search = vi.fn<SearchSource["search"]>(
      async () => await new Promise(() => {}),
    );
    const result = new QueryClient().query(
      searchSourceQueryOptions({
        locale: "en",
        source: { id: "docs", search } as unknown as SearchSource,
        term: "hello",
      }),
    );
    await vi.waitFor(() => {
      expect(search).toHaveBeenCalled();
    });

    timeout.abort();

    await expect(result).rejects.toThrow("timed out");
    expect(search.mock.calls[0]?.[0].signal.aborted).toBe(true);
  });
});
