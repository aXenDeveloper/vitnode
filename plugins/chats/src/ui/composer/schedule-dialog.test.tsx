import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  body,
  CHAT,
  conversation,
  createBrowser,
  settle,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import ScheduleDialog from "./schedule-dialog";
import ScheduledList from "./scheduled-list";

const SAVE = `POST scheduled/${CHAT}`;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("stays open until the message is scheduled, so the draft cannot change meanwhile", async () => {
  let finish: (result: object) => void = () => undefined;
  stubApi({
    [SAVE]: async () =>
      await new Promise(resolve => {
        finish = resolve;
      }),
  });
  const onDone = vi.fn<() => void>();
  const onOpenChange = vi.fn<(isOpen: boolean) => void>();
  render(
    <ScheduleDialog
      conversation={conversation()}
      isOpen
      message={{ body: body("Later"), fileIds: [], replyToId: null }}
      onDone={onDone}
      onOpenChange={onOpenChange}
      viewerId={VIEWER}
    />,
    { wrapper: createBrowser().wrapper },
  );
  await settle();
  fireEvent.click(screen.getByRole("button", { name: "Schedule message" }));
  await settle();

  const cancel = screen.getByRole("button", { name: /cancel$/ });
  expect(cancel).toHaveProperty("disabled", true);
  fireEvent.keyDown(cancel, { key: "Escape" });
  fireEvent.click(screen.getByRole("button", { name: /close$/ }));
  expect(onOpenChange).not.toHaveBeenCalled();

  finish({ id: 1 });
  await settle();
  expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
  expect(onDone).toHaveBeenCalledOnce();
});

it("forgets a cancelled change when the same message is edited again", async () => {
  stubApi({
    "GET scheduled": {
      scheduled: [
        {
          body: body("Later"),
          conversationId: CHAT,
          files: [],
          id: 1,
          sendAt: new Date(Date.now() + 86_400_000).toISOString(),
          status: "pending",
          timeZone: "UTC",
          version: 1,
        },
      ],
    },
  });
  render(
    <ScheduledList
      conversation={conversation()}
      isOpen
      onOpenChange={() => undefined}
      viewerId={VIEWER}
    />,
    { wrapper: createBrowser().wrapper },
  );
  await settle();
  const edit = screen.getByRole("button", { name: "Edit scheduled message" });
  const time = () =>
    document.querySelector<HTMLInputElement>('[type="datetime-local"]');
  fireEvent.click(edit);
  await settle();
  const saved = time()?.value;
  fireEvent.change(time()!, { target: { value: "2031-01-01T10:00" } });
  fireEvent.click(screen.getByRole("button", { name: /cancel$/ }));
  await settle();
  fireEvent.click(edit);
  await settle();

  expect(saved).toBeTruthy();
  expect(time()?.value).toBe(saved);
});
