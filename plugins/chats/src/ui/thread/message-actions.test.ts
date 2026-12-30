import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ChatMessage } from "@/contract/messages";

import { body, conversation, message, START, VIEWER } from "@/tests/browser";

import { actionsFor } from "./message-actions";
import { copyableText } from "./message-text";

const later = new Date(START.getTime() + 60_000).toISOString();
const offered = (
  item: ChatMessage,
  change: Parameters<typeof conversation>[0] = {},
  isTranslated = false,
) =>
  actionsFor(item, {
    conversation: conversation(change),
    isTranslated,
    viewerId: VIEWER,
  });

beforeEach(() => {
  vi.useFakeTimers({ now: START });
});

afterEach(() => {
  vi.useRealTimers();
});

it("offers to edit only the member's own message while its time lasts", () => {
  const own = message(1, { editableUntil: later, senderId: VIEWER });
  expect(offered(own)).toContain("edit");
  expect(offered({ ...own, senderId: 2 })).not.toContain("edit");
  // Files or a page alone can still get a caption.
  expect(offered({ ...own, body: body("") })).toContain("edit");

  vi.setSystemTime(later);
  expect(offered(own)).not.toContain("edit");
});

it("offers to translate only others' text that is not translated yet", () => {
  const own = message(1, { senderId: VIEWER });

  expect(offered(message(1))).toContain("translate");
  expect(offered(message(1), {}, true)).not.toContain("translate");
  expect(offered(own)).not.toContain("translate");
  expect(offered(message(1, { body: null }))).not.toContain("translate");
  for (const change of [
    { capabilities: { canTranslate: false } },
    { viewer: { translationMode: "off" as const } },
  ]) {
    expect(offered(message(1), change)).not.toContain("translate");
  }
});

it("offers to report others, never oneself or a deleted account", () => {
  expect(offered(message(1))).toContain("report");
  for (const senderId of [VIEWER, null]) {
    expect(offered(message(1, { senderId }))).not.toContain("report");
  }
});

it("offers nothing for a removed message", () => {
  expect(offered(message(1, { body: null, isDeleted: true })).size).toBe(0);
});

it("does not copy what a sender hid as a spoiler", () => {
  const text = copyableText({
    content: [
      {
        content: [
          { text: "It was ", type: "text" },
          { marks: [{ type: "spoiler" }], text: "the butler", type: "text" },
        ],
        type: "paragraph",
      },
    ],
    type: "doc",
  });

  expect(text).toContain("It was ");
  expect(text).not.toContain("butler");
});
