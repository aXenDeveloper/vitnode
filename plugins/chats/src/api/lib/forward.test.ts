import { describe, expect, it } from "vitest";

import { chats_conversations } from "@/database/conversations";
import { chats_messages } from "@/database/messages";
import {
  createWorld,
  doc,
  refusalOf,
  VIEWER,
  type WorldOptions,
} from "@/tests/world";

import { forwardMessage } from "./forward";
import { MESSAGE_COLUMNS } from "./message-row";

const SPOILER = { marks: [{ type: "spoiler" }], text: "x", type: "text" };

const forward = async (
  source: object | null,
  options: WorldOptions = {},
  conversationIds = [5, 5],
) => {
  const message = {
    body: doc("Look at this"),
    deletedAt: null,
    id: 60,
    senderId: VIEWER.id,
    system: null,
    ...source,
  };
  let isSourceRead = false;
  const world = createWorld({
    tables: [
      [
        chats_messages,
        fields => {
          // The first whole row is the source, the next would be a repeated send.
          if (!source || !fields || !("sequence" in fields) || isSourceRead) {
            return [];
          }
          isSourceRead =
            Object.keys(fields).length === Object.keys(MESSAGE_COLUMNS).length;

          return [message];
        },
      ],
    ],
    ...options,
  });
  let result: Awaited<ReturnType<typeof forwardMessage>> | null = null;
  const refusal = await refusalOf(async () => {
    result = await forwardMessage(
      world.c,
      VIEWER,
      { conversationId: 5, messageId: 60 },
      { clientId: "tab-1", conversationIds },
    );
  });

  return {
    copy: world.writes.find(write => write.table === "chats_messages")?.values,
    refusal: refusal?.code ?? null,
    result,
    world,
  };
};

describe("forwardMessage", () => {
  it("copies the words only: no source, files, reply or alerting mention", async () => {
    const { copy, result } = await forward({
      body: doc("Ask ", { attrs: { id: 2, label: "Ben" }, type: "mention" }),
      clientId: "original",
      context: { id: 1, type: "page" },
      replyToId: 12,
    });

    expect(result).toEqual({ refused: [], sent: [5] });
    expect(copy).toMatchObject({
      body: doc("Ask ", "@Ben"),
      clientId: "tab-1:5",
      context: null,
      isForwarded: true,
      replyToId: null,
      senderId: VIEWER.id,
    });
  });

  it("keeps somebody else's words in the private chat they were written in", async () => {
    for (const kind of ["direct", "group"] as const) {
      const { copy, refusal } = await forward({ senderId: 2 }, { kind });

      expect(refusal).toBe("forward_private");
      expect(copy).toBeUndefined();
    }
  });

  it("lets anyone's message of the global chat travel", async () => {
    const { copy, refusal } = await forward(
      { senderId: 2 },
      { kind: "global", settings: { globalEnabled: true } },
    );

    expect(refusal).toBeNull();
    expect(copy?.senderId).toBe(VIEWER.id);
  });

  it.each<[string, object | null, string]>([
    ["is not theirs to see", null, "not_found"],
    ["was deleted", { deletedAt: new Date() }, "not_found"],
    ["is an event", { system: { type: "joined" } }, "not_found"],
    ["held only files", { body: doc() }, "invalid_content"],
  ])("refuses one that %s", async (_, source, code) => {
    expect((await forward(source)).refusal).toBe(code);
  });

  it("keeps a spoiler: it still says something", async () => {
    expect((await forward({ body: doc(SPOILER) })).refusal).toBeNull();
  });

  it("names a destination that refused without the reason", async () => {
    const { result } = await forward(
      {},
      { blocks: [{ level: "block", other: 1, owner: 2 }] },
    );

    expect(result).toEqual({ refused: [5], sent: [] });
  });

  it("does not hide a failure of our own as a refusal", async () => {
    let reads = 0;

    await expect(
      forward(
        {},
        {
          tables: [
            [
              chats_messages,
              () => [
                {
                  body: doc("x"),
                  deletedAt: null,
                  senderId: VIEWER.id,
                  system: null,
                },
              ],
            ],
            [
              chats_conversations,
              () => {
                reads += 1;
                if (reads > 1) throw new Error("connection lost");

                return [
                  {
                    directHighId: 2,
                    directLowId: 1,
                    id: 5,
                    kind: "direct",
                    status: "open",
                  },
                ];
              },
            ],
          ],
        },
      ),
    ).rejects.toThrow("connection lost");
  });
});
