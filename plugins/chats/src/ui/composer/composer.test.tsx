import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { bindViewer } from "@/client/viewer";
import {
  conversation,
  createBrowser,
  PEER,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import { Composer } from "./composer";

const setup = (hasContext: boolean) => {
  const onSend = vi.fn<() => void>();
  render(
    <Composer
      autoFocus={false}
      capabilities={conversation().capabilities}
      conversation={null}
      edit={null}
      hasContext={hasContext}
      label="Write a message"
      onSend={onSend}
      profile={undefined}
      target={{ memberId: PEER }}
      viewerId={VIEWER}
    />,
    { wrapper: createBrowser().wrapper },
  );

  return onSend;
};

beforeEach(() => {
  stubApi({});
  bindViewer(VIEWER);
});
afterEach(() => {
  cleanup();
  bindViewer(null);
  vi.unstubAllGlobals();
});

it("sends an attached page without any text", () => {
  const onSend = setup(true);
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));

  expect(onSend).toHaveBeenCalledOnce();
});

it("sends nothing while there is nothing to send", () => {
  const onSend = setup(false);
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));

  expect(onSend).not.toHaveBeenCalled();
});
