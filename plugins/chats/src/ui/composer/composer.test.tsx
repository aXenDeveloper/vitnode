import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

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

it.each([true, false])(
  "saves an emptied caption only when something else stays: %s",
  async canBeEmpty => {
    const onSaveEdit = vi.fn<() => Promise<boolean>>(async () =>
      Promise.resolve(true),
    );
    render(
      <Composer
        autoFocus={false}
        capabilities={conversation().capabilities}
        conversation={conversation()}
        edit={{ body: body(""), canBeEmpty, id: 7 }}
        label="Write a message"
        onSaveEdit={onSaveEdit}
        onSend={vi.fn<() => void>()}
        profile={undefined}
        target={{ conversationId: CHAT }}
        viewerId={VIEWER}
      />,
      { wrapper: createBrowser().wrapper },
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      await Promise.resolve();
    });

    expect(onSaveEdit).toHaveBeenCalledTimes(canBeEmpty ? 1 : 0);
  },
);

it.each([
  ["closes the edit once it is saved", false],
  ["keeps the edit open for what was typed while it was saving", true],
])("%s", async (_, hasTypedOn) => {
  let finish: (isSaved: boolean) => void = () => undefined;
  const onCancelEdit = vi.fn<() => void>();
  render(
    <Composer
      autoFocus={false}
      capabilities={conversation().capabilities}
      conversation={conversation()}
      edit={{ body: body("First"), canBeEmpty: false, id: 7 }}
      label="Write a message"
      onCancelEdit={onCancelEdit}
      onSaveEdit={async () =>
        await new Promise<boolean>(resolve => {
          finish = resolve;
        })
      }
      onSend={vi.fn<() => void>()}
      profile={undefined}
      target={{ conversationId: CHAT }}
      viewerId={VIEWER}
    />,
    { wrapper: createBrowser().wrapper },
  );
  const field = screen.getByRole("textbox", { name: "Write a message" });
  fireEvent.change(field, { target: { value: "Second" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  if (hasTypedOn) fireEvent.change(field, { target: { value: "Second, and" } });
  await act(async () => {
    finish(true);
    await Promise.resolve();
  });

  expect(onCancelEdit).toHaveBeenCalledTimes(hasTypedOn ? 0 : 1);
  expect(field).toHaveProperty("value", hasTypedOn ? "Second, and" : "Second");
});
