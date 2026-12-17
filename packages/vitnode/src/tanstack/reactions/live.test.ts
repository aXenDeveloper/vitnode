import { QueryClient } from "@tanstack/react-query";
import { reactionsLiveRoom } from "@vitnode/api/lib/reactions/live/protocol";
import { describe, expect, it, vi } from "vitest";

import { createLiveFollower } from "./live";
import { reactionSummaryQueryKey } from "./query";

const target = { pluginId: "@vitnode/forum", type: "forum.comment", id: "1" };

describe("shared reaction follower", () => {
  it("joins once per connection and reconciles only changed visible summaries", async () => {
    const queryClient = new QueryClient();
    const send = vi.fn<(id: string, data: unknown) => void>();
    const follower = createLiveFollower(send, queryClient);
    const key = reactionSummaryQueryKey(target, null);
    const other = reactionSummaryQueryKey({ ...target, id: "2" }, null);
    queryClient.setQueryData(key, { seq: 3 });
    queryClient.setQueryData(other, { seq: 1 });
    follower.acquire(target);
    follower.reopened("one");
    await Promise.resolve();
    follower.reopened("one");
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(1);

    const room = reactionsLiveRoom(target);
    const { clientId } = send.mock.calls[0][1] as { clientId: string };
    const joined = {
      type: "joined",
      clientId,
    } as const;
    follower.receive({
      ...joined,
      rooms: [room],
      refused: [],
      versions: { [room]: 3 },
    });
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);

    follower.closed();
    follower.reopened("two");
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(2);
    follower.receive({
      ...joined,
      rooms: [room],
      refused: [],
      versions: { [room]: 4 },
    });
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false);
  });
});
