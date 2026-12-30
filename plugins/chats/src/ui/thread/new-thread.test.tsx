import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { readDraft, writeDraft } from "@/client/drafts";
import { bindViewer } from "@/client/viewer";
import {
  body,
  CHAT,
  conversation,
  createBrowser,
  PEER,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import { NewThreadView } from "./new-thread";

const TARGET = { memberId: PEER };

beforeEach(() => {
  bindViewer(VIEWER);
});
afterEach(() => {
  cleanup();
  bindViewer(null);
  vi.unstubAllGlobals();
});

it.each([
  ["nothing when the text stayed the same", "Hello", undefined],
  ["what was written meanwhile", "Hello again", body("Hello again")],
])("takes along %s", async (_, written, kept) => {
  const answer = Promise.withResolvers<object>();
  const calls = stubApi({
    "POST conversations/direct": async () => await answer.promise,
  });
  const onCreated = vi.fn<() => void>();
  writeDraft(TARGET, { body: body("Hello") });
  render(
    <NewThreadView onCreated={onCreated} userId={PEER} viewerId={VIEWER} />,
    { wrapper: createBrowser().wrapper },
  );
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  await waitFor(() => {
    expect(calls.map(call => call.route)).toContain(
      "POST conversations/direct",
    );
  });
  act(() => {
    writeDraft(TARGET, { body: body(written) });
  });
  answer.resolve({ conversation: conversation() });
  await waitFor(() => {
    expect(onCreated).toHaveBeenCalledOnce();
  });

  expect(readDraft(TARGET)).toBeNull();
  expect(readDraft({ conversationId: CHAT })?.body).toEqual(kept);
});
