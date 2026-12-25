import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import type { ChatMessage } from "@/contract/messages";

import { readDraft, writeDraft } from "@/client/drafts";
import { bindViewer } from "@/client/viewer";
import { body, CHAT, message, VIEWER } from "@/tests/browser";

import { useComposeState } from "./use-compose-state";

const target = { conversationId: CHAT };
const LOADED = [message(1), message(2), message(3)];

/** Answering message 2, with text already written. */
const answering = () => {
  writeDraft(target, { body: body("my answer") });
  const hook = renderHook(
    ({ messages }: { messages: ChatMessage[] }) =>
      useComposeState(CHAT, messages),
    { initialProps: { messages: LOADED } },
  );
  act(() => hook.result.current.setReply(LOADED[1]));

  return hook;
};

beforeEach(() => bindViewer(VIEWER));
afterEach(() => {
  cleanup();
  bindViewer(null);
});

it.each([
  ["deleted", [LOADED[0], message(2, { isDeleted: true }), LOADED[2]]],
  ["hidden from the viewer", [LOADED[0], LOADED[2]]],
])(
  "lets go of the message it answers once that is %s, and keeps what was written",
  (_, messages) => {
    const { rerender, result } = answering();
    rerender({ messages });

    expect(result.current.reply).toBeNull();
    expect(readDraft(target)).toEqual({ body: body("my answer") });
  },
);

it("shows the edited text, and keeps an answer to a message out of the loaded part", () => {
  const { rerender, result } = answering();
  const edited = message(2, { body: body("edited"), version: 2 });
  rerender({ messages: [LOADED[0], edited] });
  expect(result.current.reply).toEqual(edited);

  rerender({ messages: [message(40), message(41)] });
  expect(result.current.reply?.id).toBe(LOADED[1].id);
});
