import { core_moderation_word_filters } from "@vitnode/api/database/content-filters";
import { writeStaffPermissions } from "@vitnode/api/lib/staff-permission-cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorldOptions } from "@/tests/world";

import { chatsMessageCreatedEvent } from "@/api/event-definitions";
import { chats_messages } from "@/database/messages";
import { manifest } from "@/manifest.gen";
import { createWorld, doc, refusalOf, VIEWER } from "@/tests/world";

import { sendMessage } from "./send";
import { prepareDraft, writeMessage } from "./write-message";

const NOW = new Date("2026-03-01T12:00:00Z");
const secondsAgo = (seconds: number) =>
  new Date(NOW.getTime() - seconds * 1000);
const GLOBAL: WorldOptions = {
  kind: "global",
  settings: { globalEnabled: true, globalSlowModeSeconds: 30 },
};

/** Sends, with the viewer's own earlier messages sent this many seconds ago, oldest first. */
const send = async (
  options: WorldOptions = {},
  {
    earlier = [],
    isModerator = false,
    text = "Our secret",
  }: {
    earlier?: number[];
    isModerator?: boolean;
    text?: string;
  } = {},
) => {
  const world = createWorld({
    tables: [
      [
        chats_messages,
        fields =>
          Object.keys(fields ?? {}).join() === "createdAt"
            ? earlier.map(seconds => ({ createdAt: secondsAgo(seconds) }))
            : [],
      ],
    ],
    ...options,
  });
  if (isModerator) {
    await writeStaffPermissions(
      world.c,
      { type: "moderator", userId: VIEWER.id },
      {
        permissions: [
          { module: "global", permission: "can_remove", plugin: manifest.id },
        ],
        root: false,
        staff: true,
      },
    );
  }
  const refusal = await refusalOf(async () => {
    await sendMessage(world.c, {
      conversationId: 5,
      input: { body: doc(text), clientId: "tab-1" },
      viewer: VIEWER,
    });
  });

  return {
    ...world,
    inserted: world.writes.filter(write => write.kind === "insert"),
    refusal,
  };
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("sendMessage", () => {
  it("writes the message and announces it without its text", async () => {
    const { c, inserted, refusal, sent } = await send();

    expect(refusal).toBeNull();
    expect(inserted.map(write => write.table)).toEqual(["chats_messages"]);
    expect(c.get("events").emit).toHaveBeenCalledWith(
      chatsMessageCreatedEvent,
      { conversationId: 5, kind: "direct", messageId: 1, senderId: VIEWER.id },
    );
    expect(sent.map(item => item.userId)).toEqual([1, 2]);
    expect(JSON.stringify(sent)).not.toContain("secret");
  });

  it("answers a repeated send with the first message and nothing else", async () => {
    const { c, refusal, sent, writes } = await send({
      tables: [[chats_messages, [{ id: 60, senderId: VIEWER.id }]]],
    });

    expect(refusal).toBeNull();
    expect(writes).toEqual([]);
    expect(sent).toEqual([]);
    expect(c.get("events").emit).not.toHaveBeenCalled();
  });

  it("says when the next message fits the role's messages per minute", async () => {
    const roles = { viewer: { "messages.per_minute": 2 } };

    expect((await send({ roles }, { earlier: [50] })).refusal).toBeNull();
    // Three were sent while the limit was higher: two have to age out.
    expect((await send({ roles }, { earlier: [50, 40, 10] })).refusal).toEqual({
      code: "rate_limited",
      limit: 2,
      retryAt: secondsAgo(40 - 60).toISOString(),
      status: 429,
    });
  });

  it("holds slow mode in the global chat, except for its moderators", async () => {
    expect((await send(GLOBAL, { earlier: [10] })).refusal).toEqual({
      code: "slow_mode",
      limit: 30,
      retryAt: secondsAgo(10 - 30).toISOString(),
      status: 429,
    });
    expect(
      (await send(GLOBAL, { earlier: [10], isModerator: true })).refusal,
    ).toBeNull();
    expect(
      (await send({ ...GLOBAL, kind: "group" }, { earlier: [10] })).refusal,
    ).toBeNull();
  });

  it("keeps files out of the text that asks for a conversation", async () => {
    const world = createWorld({ conversation: { status: "request" } });
    const access = await world.access();
    const draft = await prepareDraft(world.c, VIEWER, {
      body: doc("Hi"),
      clientId: "tab-1",
      fileIds: [9],
    });

    expect(
      (
        await refusalOf(
          async () => await writeMessage(world.c, world.db, access, draft),
        )
      )?.code,
    ).toBe("request_text_only");
    expect(world.writes).toEqual([]);
  });

  it.each([
    ["reject", "direct", "blocked_words"],
    ["moderate", "direct", null],
    // Chats have no queue where someone could look first.
    ["moderate", "global", "blocked_words"],
  ] as const)(
    "follows a word filter that says %s in a %s chat",
    async (action, kind, code) => {
      const { refusal } = await send({
        kind,
        settings: { globalEnabled: true },
        tables: [
          [chats_messages, []],
          [
            core_moderation_word_filters,
            [
              {
                action,
                applyToProfiles: false,
                enabled: true,
                id: 1,
                match: "word",
                pattern: "secret",
                replacement: null,
              },
            ],
          ],
        ],
      });

      expect(refusal?.code ?? null).toBe(code);
    },
  );
});
