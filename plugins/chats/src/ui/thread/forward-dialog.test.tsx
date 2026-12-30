import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  CHAT,
  conversation,
  createBrowser,
  message,
  refusal,
  settle,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import ForwardDialog from "./forward-dialog";

const FORWARD = `POST messages/${CHAT}/101/forward`;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("repeats a failed forward under the same key and a new one under another", async () => {
  let isDown = true;
  const calls = stubApi({
    [FORWARD]: () =>
      isDown
        ? refusal(503, { code: "unavailable" })
        : { refused: [], sent: [{ conversationId: 11, messageId: 5 }] },
    "GET inbox": {
      conversations: [conversation({ id: 11, name: "Team" })],
      invites: [],
      nextCursor: null,
      people: {},
    },
  });
  const { wrapper } = createBrowser();
  const onOpenChange = vi.fn<(isOpen: boolean) => void>();
  const dialog = (isOpen: boolean) => (
    <ForwardDialog
      isOpen={isOpen}
      message={message(1)}
      onOpenChange={onOpenChange}
      viewerId={VIEWER}
    />
  );
  const { rerender } = render(dialog(true), { wrapper });
  await settle();
  const pick = () => fireEvent.click(screen.getByText("Team"));
  const send = async () => {
    fireEvent.click(screen.getByRole("button", { name: /^Forward/ }));
    await settle();
  };

  pick();
  await send();
  isDown = false;
  await send();
  expect(onOpenChange).toHaveBeenLastCalledWith(false);

  rerender(dialog(false));
  rerender(dialog(true));
  await settle();
  pick();
  await send();

  const keys = calls
    .filter(call => call.route === FORWARD)
    .map(call => (call.body as { clientId: string }).clientId);
  expect(keys).toHaveLength(3);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);
});

it("stays open while it is sending", async () => {
  stubApi({
    [FORWARD]: async () => await new Promise(() => undefined),
    "GET inbox": {
      conversations: [conversation({ id: 11, name: "Team" })],
      invites: [],
      nextCursor: null,
      people: {},
    },
  });
  const onOpenChange = vi.fn<(isOpen: boolean) => void>();
  render(
    <ForwardDialog
      isOpen
      message={message(1)}
      onOpenChange={onOpenChange}
      viewerId={VIEWER}
    />,
    { wrapper: createBrowser().wrapper },
  );
  await settle();
  fireEvent.click(screen.getByText("Team"));
  fireEvent.click(screen.getByRole("button", { name: /^Forward/ }));
  await settle();
  fireEvent.click(screen.getByRole("button", { name: /close$/ }));

  expect(onOpenChange).not.toHaveBeenCalled();
});
