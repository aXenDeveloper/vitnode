import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ChatMessage } from "@/contract/messages";

import { readDraft, writeDraft } from "@/client/drafts";
import { bindViewer } from "@/client/viewer";
import {
  body,
  CHAT,
  createBrowser,
  message,
  messagePage,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import { useComposeState } from "./use-compose-state";

const HISTORY = `GET messages/${CHAT}`;
const target = { conversationId: CHAT };
const LOADED = [message(1), message(2), message(3)];

/** Answering one of the loaded messages, with text already written. */
const answering = (sequence: number, server: ChatMessage[]) => {
  const calls = stubApi({ [HISTORY]: messagePage(server) });
  writeDraft(target, { body: body("my answer") });
  const hook = renderHook(
    ({ messages }: { messages: ChatMessage[] }) =>
      useComposeState({ conversationId: CHAT, messages, viewerId: VIEWER }),
    {
      initialProps: { messages: LOADED },
      wrapper: createBrowser().wrapper,
    },
  );
  act(() => hook.result.current.setReply(LOADED[sequence - 1]));

  return { ...hook, calls };
};

beforeEach(() => bindViewer(VIEWER));
afterEach(() => {
  cleanup();
  bindViewer(null);
  vi.unstubAllGlobals();
});

it("lets go of the message it answers once that is deleted, and keeps what was written", () => {
  const { calls, rerender, result } = answering(2, LOADED);
  rerender({
    messages: [LOADED[0], message(2, { isDeleted: true }), LOADED[2]],
  });

  expect(result.current.reply).toBeNull();
  expect(readDraft(target)).toEqual({ body: body("my answer") });
  expect(calls).toEqual([]);
});

it.each([
  ["the oldest", 1, [LOADED[1], LOADED[2]]],
  ["one in between", 2, [LOADED[0], LOADED[2]]],
  ["the newest", 3, [LOADED[0], LOADED[1]]],
])(
  "lets go of the message it answers once that is hidden: %s",
  async (_, sequence, messages) => {
    const { rerender, result } = answering(sequence, messages);
    rerender({ messages });

    await waitFor(() => expect(result.current.reply).toBeNull());
    expect(readDraft(target)).toEqual({ body: body("my answer") });
  },
);

it("lets go of it when no message is left", async () => {
  const { rerender, result } = answering(1, []);
  rerender({ messages: [] });

  await waitFor(() => expect(result.current.reply).toBeNull());
});

it("keeps the answer while another part of the history is shown, with the text as it is now", async () => {
  const edited = message(2, { body: body("edited"), version: 2 });
  const { calls, rerender, result } = answering(2, [LOADED[0], edited]);
  rerender({ messages: [message(40), message(41)] });

  expect(result.current.reply?.id).toBe(LOADED[1].id);
  await waitFor(() => expect(result.current.reply).toEqual(edited));
  expect(calls).toHaveLength(1);
});
