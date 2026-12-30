import { afterEach, describe, expect, it, vi } from "vitest";

import { chats_preferences, chats_settings } from "@/database/settings";
import { createWorld } from "@/tests/world";

import { retentionCutoffs } from "./retention";
import {
  loadChatsSettings,
  loadPreferencesOf,
  savePreferences,
} from "./settings";

afterEach(() => {
  vi.useRealTimers();
});

describe("loadChatsSettings", () => {
  it("starts with AI and the global chat off", async () => {
    const { db } = createWorld({ tables: [[chats_settings, []]] });

    expect(await loadChatsSettings(db)).toMatchObject({
      globalAiEnabled: false,
      globalEnabled: false,
      privateAiEnabled: false,
      revision: 0,
    });
  });

  it("drops a stored value that no longer fits, and only that one", async () => {
    const { db } = createWorld({
      tables: [
        [
          chats_settings,
          [
            {
              revision: 3,
              values: { globalEnabled: true, globalSlowModeSeconds: "fast" },
            },
          ],
        ],
      ],
    });

    expect(await loadChatsSettings(db)).toMatchObject({
      globalEnabled: true,
      globalSlowModeSeconds: 0,
    });
  });
});

describe("loadPreferencesOf", () => {
  it("consents to no AI for a member who never chose", async () => {
    const { db } = createWorld();

    expect(
      await loadPreferencesOf(db, { defaultAudience: "mutual" }, 2),
    ).toMatchObject({ aiGlobal: false, aiPrivate: false, audience: "mutual" });
  });
});

describe("savePreferences", () => {
  const save = async (change: Parameters<typeof savePreferences>[2]) => {
    const { c, writes } = createWorld({
      tables: [
        [
          chats_preferences,
          [{ aiPrivate: true, aiRevision: 4, userId: 1, values: {} }],
        ],
      ],
    });
    await savePreferences(c, 1, change);

    return writes.at(-1)?.values;
  };

  it("voids earlier AI results only when an AI choice changes", async () => {
    expect(await save({ aiPrivate: false })).toMatchObject({
      aiPrivate: false,
      aiRevision: 5,
    });
    expect(await save({ aiPrivate: true, shareTyping: false })).toMatchObject({
      aiRevision: 4,
      shareTyping: false,
    });
  });
});

describe("retentionCutoffs", () => {
  it("keeps a kind without a limit and never mixes private and global", () => {
    vi.useFakeTimers({ now: new Date("2026-03-31T00:00:00Z") });

    expect(
      retentionCutoffs({ globalRetentionDays: 90, privateRetentionDays: null }),
    ).toEqual([
      { before: new Date("2025-12-31T00:00:00Z"), kinds: ["global"] },
    ]);
    expect(
      retentionCutoffs({ globalRetentionDays: null, privateRetentionDays: 30 }),
    ).toEqual([
      { before: new Date("2026-03-01T00:00:00Z"), kinds: ["direct", "group"] },
    ]);
  });
});
