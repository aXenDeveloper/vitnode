import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { Coachmark } from "./coachmark";

test("dismissing a hint leaves the task untouched and available on reopen", async () => {
  const onSelect = vi.fn();
  render(
    <Coachmark
      action={{ label: "Edit layout", onSelect }}
      closeLabel="Close tip"
      description="Drag widgets to change their order."
      title="Widgets"
      triggerLabel="Layout tips"
    />,
  );

  const trigger = screen.getByRole("button", { name: "Layout tips" });
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(trigger);
  const panel = await screen.findByRole("dialog", { name: "Widgets" });
  fireEvent.click(within(panel).getByRole("button", { name: "Close tip" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(onSelect).not.toHaveBeenCalled();

  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole("button", { name: "Edit layout" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(onSelect).toHaveBeenCalledTimes(1);
});
