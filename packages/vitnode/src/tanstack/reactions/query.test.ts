import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as transport from "../fetcher";
import * as render from "../prerender";
import { queryReactions, reactionSummaryQueryOptions } from "./query";

const target = { pluginId: "@vitnode/forum", type: "forum.comment", id: "1" };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("reaction reads", () => {
  it("skips the session, catalog and summaries during shared renders", async () => {
    vi.spyOn(render, "isSharedRenderRequest").mockReturnValue(true);
    const client = new QueryClient();

    await queryReactions(client, [target]);

    expect(client.getQueryCache().getAll()).toHaveLength(0);
  });

  it("batches a thread without combining concurrent renders or viewers", async () => {
    const fetch = vi
      .spyOn(transport, "fetcher")
      .mockRejectedValue(new Error("offline"));
    const first = new QueryClient();
    const second = new QueryClient();
    const read = async (client: QueryClient, id: string, viewer: number) =>
      await client.query({
        ...reactionSummaryQueryOptions({ ...target, id }, viewer),
        retry: false,
      });

    await Promise.allSettled([
      read(first, "1", 1),
      read(first, "2", 1),
      read(second, "1", 1),
      read(first, "3", 2),
    ]);

    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenCalledWith(
      expect.objectContaining({
        args: {
          query: { ids: "1,2", pluginId: target.pluginId, type: target.type },
        },
      }),
    );
  });
});
